const fs = require('fs');
const path = require('path');
const receiptRepo = require('../../repository/receiptRepository');

const MAX_BULK_ROWS = 500;
const REQUIRED_INVOICE_HEADERS = ['cust_cd', 'no_invoice'];

const STATIC_INVOICE_KEYS = new Set([
  'tanggal',
  'cust_cd',
  'cust_nm',
  'no_invoice',
  'invoice_date',
  'due_date',
  'no_bpb',
  'no_faktur_pajak',
  'nominal',
  'note',
]);

const KNOWN_INVOICE_HEADERS = new Set([
  ...STATIC_INVOICE_KEYS,
  'kode_cust',
  'customer_code',
  'nama_cust',
  'customer',
  'customer_name',
  'invoice_no',
  'nomor_invoice',
  'tgl_invoice',
  'tanggal_invoice',
  'jatuh_tempo',
  'tgl_jatuh_tempo',
  'bpb',
  'faktur_pajak',
  'amount',
  'total',
  'catatan',
]);

function parseDateToIso(val) {
  if (!val) return null;
  const raw = String(val).trim();
  if (!raw) return null;

  // Sudah YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const [y, m, d] = raw.split('-').map(Number);
    const candidate = new Date(Date.UTC(y, m - 1, d));
    if (
      candidate.getUTCFullYear() !== y ||
      candidate.getUTCMonth() !== m - 1 ||
      candidate.getUTCDate() !== d
    ) {
      return null;
    }
    return raw;
  }

  // DD/MM/YYYY atau DD-MM-YYYY (umum dari Excel / CSV Indonesia)
  const dmy = raw.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    const year = Number(dmy[3]);
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;

    const candidate = new Date(Date.UTC(year, month - 1, day));
    if (
      candidate.getUTCFullYear() !== year ||
      candidate.getUTCMonth() !== month - 1 ||
      candidate.getUTCDate() !== day
    ) {
      return null;
    }

    return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }

  // Format ISO / timestamp lain yang valid
  const parsed = new Date(raw);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }

  return null;
}

function parseStrictNominal(val) {
  if (val === null || val === undefined) return null;
  const raw = String(val).trim();
  if (!raw) return null;
  if (/[a-zA-Z@#$%^&*_=+<>?\\|~`]/.test(raw)) return null;

  let cleaned = raw.replace(/rp/gi, '').replace(/\s+/g, '');
  if (cleaned.includes(',') && cleaned.includes('.')) {
    cleaned =
      cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')
        ? cleaned.replace(/\./g, '').replace(',', '.')
        : cleaned.replace(/,/g, '');
  } else if (cleaned.includes(',') && !cleaned.includes('.')) {
    const parts = cleaned.split(',');
    cleaned =
      parts.length === 2 && parts[1].length <= 2
        ? cleaned.replace(',', '.')
        : cleaned.replace(/,/g, '');
  } else if (cleaned.split('.').length > 2) {
    cleaned = cleaned.replace(/\./g, '');
  }

  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) && num > 0 ? num : null;
}

function splitCsvLine(line, delimiter) {
  const result = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function normalizeInvoiceRow(row, mapping = {}) {
  const mapped = {};
  const extraData = {};

  for (const [rawKey, val] of Object.entries(row || {})) {
    const targetKey = mapping[rawKey] || rawKey;
    if (STATIC_INVOICE_KEYS.has(targetKey)) {
      mapped[targetKey] = val;
    } else if (val !== undefined && val !== null && String(val).trim() !== '') {
      extraData[rawKey] = val;
    }
  }

  return {
    tanggal: parseDateToIso(mapped.tanggal),
    cust_cd: String(mapped.cust_cd || '').trim(),
    cust_nm: String(mapped.cust_nm || '').trim(),
    no_invoice: String(mapped.no_invoice || '').trim(),
    invoice_date: parseDateToIso(mapped.invoice_date),
    due_date: parseDateToIso(mapped.due_date),
    no_bpb: mapped.no_bpb ? String(mapped.no_bpb).trim() : null,
    no_faktur_pajak: mapped.no_faktur_pajak ? String(mapped.no_faktur_pajak).trim() : null,
    nominal: mapped.nominal,
    note: mapped.note ? String(mapped.note).trim() : null,
    extra_data: extraData,
  };
}

function parseCsvBufferStrict(buffer) {
  const text = buffer.toString('utf8').replace(/^\uFEFF/, '');
  if (text.includes('\0') || /^\s*<!doctype html|^\s*<html|^\s*\{/i.test(text)) {
    return { error: 'File bukan CSV valid (terdeteksi HTML/JSON/biner).', rows: [] };
  }

  const lines = text.split(/\r\n|\n/).filter((l) => l.trim() !== '');
  if (lines.length < 2) {
    return { error: 'File CSV harus memiliki header template dan minimal 1 baris data.', rows: [] };
  }
  if (lines.length - 1 > MAX_BULK_ROWS) {
    return { error: `Maksimal ${MAX_BULK_ROWS} baris faktur per impor.`, rows: [] };
  }

  const headerLine = lines[0];
  const delimiter = headerLine.includes('\t')
    ? '\t'
    : headerLine.split(';').length > headerLine.split(',').length
      ? ';'
      : ',';

  const headers = splitCsvLine(headerLine, delimiter).map((h) =>
    h.trim().toLowerCase().replace(/\s+/g, '_')
  );

  const recognizedHeaders = headers.filter((h) => KNOWN_INVOICE_HEADERS.has(h));
  const unknownHeaders = headers.filter((h) => h && !KNOWN_INVOICE_HEADERS.has(h));

  const hasCust = headers.some((h) => ['cust_cd', 'kode_cust', 'customer_code'].includes(h));
  const hasInv = headers.some((h) => ['no_invoice', 'invoice_no', 'nomor_invoice'].includes(h));

  if (recognizedHeaders.length < 3 || !hasCust || !hasInv) {
    return {
      error: `Header CSV tidak sesuai template. Wajib ada minimal ${REQUIRED_INVOICE_HEADERS.join(' & ')} serta kolom template resmi.`,
      rows: [],
    };
  }
  if (unknownHeaders.length > 0) {
    return {
      error: `Kolom CSV tidak dikenali: ${unknownHeaders.join(', ')}. Gunakan template resmi.`,
      rows: [],
    };
  }

  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i], delimiter);
    const row = {};
    headers.forEach((h, idx) => {
      row[h] = cols[idx] !== undefined ? cols[idx] : '';
    });
    rows.push(row);
  }
  return { error: null, rows };
}

function parseMapping(rawMapping) {
  if (!rawMapping) return {};
  if (typeof rawMapping === 'object') return rawMapping;
  try {
    return JSON.parse(rawMapping);
  } catch {
    return {};
  }
}

function saveSignaturePng(base64Data, receiptId) {
  if (!base64Data || typeof base64Data !== 'string') return null;
  const clean = base64Data.replace(/^data:image\/png;base64,/, '').trim();
  if (!clean) return null;
  const dir = path.join(process.cwd(), 'public', 'uploads', 'receipts', receiptId);
  fs.mkdirSync(dir, { recursive: true });
  const filePath = path.join(dir, 'receiver.png');
  fs.writeFileSync(filePath, Buffer.from(clean, 'base64'));
  return `/uploads/receipts/${receiptId}/receiver.png`;
}

exports.listReceipts = async (req, res) => {
  try {
    const data = await receiptRepo.listReceipts({
      scope: req.query.scope || 'all',
      receiptType: req.query.receipt_type || 'ALL',
      status: req.query.status || 'ALL',
      userId: req.user?.id,
    });
    return res.json({ success: true, data });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

exports.getInbox = async (req, res) => {
  try {
    const data = await receiptRepo.listReceipts({
      scope: 'inbox',
      receiptType: req.query.receipt_type || 'ALL',
      status: req.query.status || 'ALL',
      userId: req.user?.id,
    });
    return res.json({ success: true, data });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

exports.getReceiptDetail = async (req, res) => {
  try {
    const data = await receiptRepo.getReceiptDetail(req.params.id);
    if (!data) {
      return res.status(404).json({ success: false, message: 'Tanda terima tidak ditemukan' });
    }
    return res.json({ success: true, data });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

exports.createReceipt = async (req, res) => {
  try {
    const actorUserId = req.user?.id;
    if (!req.body.receiver_user_id || !req.body.receipt_type) {
      return res.status(400).json({ success: false, message: 'receiver_user_id dan receipt_type wajib diisi' });
    }
    const payload = {
      ...req.body,
      due_return_date: req.body.due_return_date ? parseDateToIso(req.body.due_return_date) : null,
    };
    const data = await receiptRepo.createReceipt(payload, actorUserId, req.ip);
    return res.status(201).json({ success: true, data });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

exports.sendToReceiver = async (req, res) => {
  try {
    const data = await receiptRepo.sendToReceiver(req.params.id, req.user?.id, req.ip);
    return res.json({ success: true, data });
  } catch (err) {
    return res.status(400).json({ success: false, message: err.message });
  }
};

exports.addItems = async (req, res) => {
  try {
    const items = Array.isArray(req.body.items) ? req.body.items : [];
    if (!items.length) {
      return res.status(400).json({ success: false, message: 'Daftar item wajib diisi' });
    }
    const data = await receiptRepo.addItems(req.params.id, items, req.user?.id, req.ip);
    return res.json({ success: true, data });
  } catch (err) {
    return res.status(400).json({ success: false, message: err.message });
  }
};

exports.bulkImportInvoices = async (req, res) => {
  try {
    const actorUserId = req.user?.id;
    const mapping = parseMapping(req.body.mapping);

    let rawRows = [];
    if (req.file?.buffer) {
      const parsed = parseCsvBufferStrict(req.file.buffer);
      if (parsed.error) {
        return res.status(400).json({ success: false, message: parsed.error });
      }
      rawRows = parsed.rows;
    } else if (Array.isArray(req.body.rows)) {
      if (!req.body.rows.length) {
        return res.status(400).json({ success: false, message: 'Daftar rows faktur wajib diisi.' });
      }
      if (req.body.rows.length > MAX_BULK_ROWS) {
        return res.status(400).json({
          success: false,
          message: `Maksimal ${MAX_BULK_ROWS} baris faktur per impor.`,
        });
      }
      rawRows = req.body.rows;
    } else {
      return res.status(400).json({ success: false, message: 'File CSV atau array rows wajib dikirim.' });
    }

    const errors = [];
    const seen = new Set();
    const normalized = [];

    rawRows.forEach((r, idx) => {
      const rowNum = idx + 1;
      const item = normalizeInvoiceRow(r, mapping);
      const nominal = parseStrictNominal(item.nominal);

      if (!item.cust_cd || !item.no_invoice) {
        errors.push(`Baris ${rowNum}: cust_cd dan no_invoice wajib diisi.`);
        return;
      }

      const dupKey = `${item.cust_cd.toLowerCase()}::${item.no_invoice.toLowerCase()}`;
      if (seen.has(dupKey)) {
        errors.push(`Baris ${rowNum}: duplikat no_invoice "${item.no_invoice}".`);
        return;
      }
      seen.add(dupKey);

      if (nominal === null) {
        errors.push(`Baris ${rowNum}: nominal tidak valid (harus angka > 0).`);
        return;
      }

      if (r.invoice_date && !item.invoice_date) {
        errors.push(`Baris ${rowNum}: format invoice_date tidak valid.`);
        return;
      }
      if (r.due_date && !item.due_date) {
        errors.push(`Baris ${rowNum}: format due_date tidak valid.`);
        return;
      }

      normalized.push({ ...item, nominal });
    });

    if (errors.length > 0) {
      return res.status(400).json({
        success: false,
        message: errors.slice(0, 5).join(' | '),
        errors: errors.slice(0, 25),
      });
    }

    if (!normalized.length) {
      return res.status(400).json({ success: false, message: 'Tidak ada baris faktur valid untuk diimport.' });
    }

    const summary = await receiptRepo.bulkInsertInvoices(req.params.id, normalized, actorUserId, req.ip);
    return res.json({ success: true, data: summary });
  } catch (err) {
    const status = err.code === 'RECEIPT_NOT_FOUND' ? 404 : err.code === 'FORBIDDEN_RECEIPT_OWNER' ? 403 : 400;
    return res.status(status).json({
      success: false,
      code: err.code || 'BULK_IMPORT_FAILED',
      message: err.message,
      errors: err.details || undefined,
    });
  }
};

exports.confirmReceipt = async (req, res) => {
  try {
    const actorUserId = req.user?.id;
    const { signature_base64, decisions = [], note } = req.body || {};

    const hasPendingDecision =
      Array.isArray(decisions) && decisions.some((d) => d?.status === 'PENDING');

    const signaturePath = signature_base64
      ? saveSignaturePng(signature_base64, req.params.id)
      : null;

    if (!hasPendingDecision && !signaturePath) {
      return res.status(400).json({
        success: false,
        message: 'Tanda tangan penerima wajib diisi untuk konfirmasi final.',
      });
    }

    const data = await receiptRepo.confirmReceipt(
      req.params.id,
      actorUserId,
      {
        signatureReceiverPath: signaturePath,
        decisions: Array.isArray(decisions) ? decisions : [],
        note,
      },
      req.ip,
      req.headers['user-agent']
    );

    return res.json({ success: true, data });
  } catch (err) {
    return res.status(400).json({ success: false, message: err.message });
  }
};

exports.voidReceipt = async (req, res) => {
  try {
    const reason = String(req.body.void_reason || '').trim();
    if (!reason) {
      return res.status(400).json({ success: false, message: 'Alasan pembatalan wajib diisi' });
    }
    const data = await receiptRepo.voidReceipt(req.params.id, req.user?.id, reason, req.ip);
    return res.json({ success: true, data });
  } catch (err) {
    return res.status(400).json({ success: false, message: err.message });
  }
};