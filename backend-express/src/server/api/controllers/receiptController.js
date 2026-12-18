const fs = require('fs');
const path = require('path');
const receiptRepo = require('../../repository/receiptRepository');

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

function parseDateToIso(val) {
  if (!val) return null;
  const raw = String(val).trim();
  if (!raw) return null;

  // Sudah YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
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
    nominal: Number(String(mapped.nominal ?? 0).replace(/[^\d.-]/g, '')) || 0,
    note: mapped.note ? String(mapped.note).trim() : null,
    extra_data: extraData,
  };
}

function parseCsvBuffer(buffer) {
  const text = buffer.toString('utf8').replace(/^\uFEFF/, '');
  const lines = text.split(/\r\n|\n/).filter((l) => l.trim() !== '');
  if (lines.length < 2) return [];

  const delimiter = lines[0].includes('\t') ? '\t' : ',';
  const headers = lines[0].split(delimiter).map((h) => h.trim().toLowerCase());
  const rows = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(delimiter);
    const row = {};
    headers.forEach((h, idx) => {
      row[h] = cols[idx] !== undefined ? cols[idx].trim() : '';
    });
    rows.push(row);
  }
  return rows;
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
      rawRows = parseCsvBuffer(req.file.buffer);
    } else if (Array.isArray(req.body.rows)) {
      rawRows = req.body.rows;
    }

    const normalized = rawRows
      .map((r) => normalizeInvoiceRow(r, mapping))
      .filter((r) => r.tanggal && r.cust_cd && r.no_invoice);

    if (!normalized.length) {
      return res.status(400).json({ success: false, message: 'Tidak ada baris faktur valid untuk diimport' });
    }

    const summary = await receiptRepo.bulkInsertInvoices(req.params.id, normalized, actorUserId, req.ip);
    return res.json({ success: true, data: summary });
  } catch (err) {
    return res.status(400).json({ success: false, message: err.message });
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