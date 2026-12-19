const crypto = require('crypto');
const pool = require('../../config/db');

function buildIdentifiers() {
  return {
    id: crypto.randomUUID(),
    verificationCode: crypto.randomBytes(6).toString('hex').toUpperCase(),
  };
}

async function generateReceiptNumber(client, { namaCab = 'IAPSBY', receiptType = 'INVOICE', now = new Date() }) {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const periodKey = `${year}-${month}`;

  const { rows } = await client.query(
    `
    INSERT INTO digital_receipt_sequences (nama_cab, period_key, last_number)
    VALUES ($1, $2, 1)
    ON CONFLICT (nama_cab, period_key)
    DO UPDATE SET last_number = digital_receipt_sequences.last_number + 1
    RETURNING last_number
    `,
    [namaCab, periodKey]
  );

  const seq = String(rows[0].last_number).padStart(4, '0');
  const prefix = receiptType === 'INVOICE' ? 'INV' : 'BAST';
  return `TT/${prefix}-${namaCab}/${year}/${month}/${seq}`;
}

async function writeLog(client, { receiptId, actorUserId, action, ipAddress, metaJson = null }) {
  await client.query(
    `
    INSERT INTO digital_receipt_logs (receipt_id, actor_user_id, action, ip_address, meta_json)
    VALUES ($1, $2, $3, $4, $5::jsonb)
    `,
    [receiptId, actorUserId || null, action, ipAddress || null, metaJson ? JSON.stringify(metaJson) : null]
  );
}

async function listReceipts({ scope = 'inbox', receiptType = 'ALL', status = 'ALL', userId }) {
  if (!userId) return [];

  const conditions = [];
  const params = [];
  let idx = 1;

  if (scope === 'sent') {
    conditions.push(`r.sender_user_id = $${idx++}`);
    params.push(userId);
  } else {
    conditions.push(`r.receiver_user_id = $${idx++}`);
    params.push(userId);
  }

  if (receiptType && receiptType !== 'ALL') {
    conditions.push(`r.receipt_type = $${idx++}`);
    params.push(receiptType);
  }

  if (status && status !== 'ALL') {
    conditions.push(`r.status = $${idx++}`);
    params.push(status);
  }

  const { rows } = await pool.query(
    `
    SELECT
      r.*,
      su.name AS sender_name,
      ru.name AS receiver_name
    FROM digital_receipts r
    LEFT JOIN users su ON su.id = r.sender_user_id
    LEFT JOIN users ru ON ru.id = r.receiver_user_id
    WHERE ${conditions.join(' AND ')}
    ORDER BY r.created_at DESC
    `,
    params
  );

  return rows;
}

async function getReceiptDetail(receiptId) {
  const { rows: receiptRows } = await pool.query(
    `
    SELECT
      r.*,
      su.name AS sender_name,
      su.email AS sender_email,
      ru.name AS receiver_name,
      ru.email AS receiver_email
    FROM digital_receipts r
    LEFT JOIN users su ON su.id = r.sender_user_id
    LEFT JOIN users ru ON ru.id = r.receiver_user_id
    WHERE r.id = $1
    `,
    [receiptId]
  );

  if (!receiptRows.length) return null;

  const [itemsRes, invoicesRes, logsRes] = await Promise.all([
    pool.query(`SELECT * FROM digital_receipt_items WHERE receipt_id = $1 ORDER BY line_no ASC`, [receiptId]),
    pool.query(`SELECT * FROM digital_receipt_invoices WHERE receipt_id = $1 ORDER BY line_no ASC`, [receiptId]),
    pool.query(
      `
      SELECT l.*, u.name AS actor_name
      FROM digital_receipt_logs l
      LEFT JOIN users u ON u.id = l.actor_user_id
      WHERE l.receipt_id = $1
      ORDER BY l.created_at DESC
      `,
      [receiptId]
    ),
  ]);

  return {
    receipt: receiptRows[0],
    items: itemsRes.rows,
    invoices: invoicesRes.rows,
    logs: logsRes.rows,
  };
}

async function createReceipt(payload, actorUserId, ipAddress) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { id, verificationCode } = buildIdentifiers();
    const namaCab = payload.nama_cab || 'IAPSBY';
    const receiptNumber = await generateReceiptNumber(client, {
      namaCab,
      receiptType: payload.receipt_type,
    });

    const { rows } = await client.query(
      `
      INSERT INTO digital_receipts (
        id, receipt_number, receipt_type, status, source_receipt_id,
        plant_cd, nama_cab, kode_spoint, nama_spoint_snapshot, area_snapshot,
        sender_user_id, receiver_user_id, due_return_date, note, verification_code
      )
      VALUES (
        $1, $2, $3, 'DRAFT', $4,
        $5, $6, $7, $8, $9,
        $10, $11, $12, $13, $14
      )
      RETURNING *
      `,
      [
        id,
        receiptNumber,
        payload.receipt_type,
        payload.source_receipt_id || null,
        payload.plant_cd || '5217',
        namaCab,
        payload.kode_spoint || null,
        payload.nama_spoint_snapshot || null,
        payload.area_snapshot || null,
        actorUserId,
        payload.receiver_user_id,
        payload.due_return_date || null,
        payload.note || null,
        verificationCode,
      ]
    );

    await writeLog(client, {
      receiptId: id,
      actorUserId,
      action: 'CREATED',
      ipAddress,
      metaJson: { receipt_number: receiptNumber, receipt_type: payload.receipt_type },
    });

    await client.query('COMMIT');
    return rows[0];
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function sendToReceiver(receiptId, actorUserId, ipAddress) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { rows } = await client.query(
      `SELECT * FROM digital_receipts WHERE id = $1 FOR UPDATE`,
      [receiptId]
    );
    if (!rows.length) throw new Error('RECEIPT_NOT_FOUND');

    const receipt = rows[0];
    if (String(receipt.sender_user_id) !== String(actorUserId)) throw new Error('FORBIDDEN_SENDER');
    if (receipt.status !== 'DRAFT') throw new Error('INVALID_STATUS');

    const countTable =
      receipt.receipt_type === 'INVOICE' ? 'digital_receipt_invoices' : 'digital_receipt_items';
    const { rows: cntRows } = await client.query(
      `SELECT COUNT(*)::int AS cnt FROM ${countTable} WHERE receipt_id = $1`,
      [receiptId]
    );
    if (cntRows[0].cnt === 0) throw new Error('EMPTY_DETAILS');

    const { rows: updated } = await client.query(
      `
      UPDATE digital_receipts
      SET status = 'PENDING_SIGN', updated_at = NOW()
      WHERE id = $1
      RETURNING *
      `,
      [receiptId]
    );

    await writeLog(client, {
      receiptId,
      actorUserId,
      action: 'SENT',
      ipAddress,
      metaJson: { receiver_user_id: receipt.receiver_user_id, item_count: cntRows[0].cnt },
    });

    await client.query('COMMIT');
    return updated[0];
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function addItems(receiptId, items, actorUserId, ipAddress) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { rows: receiptRows } = await client.query(
      `SELECT id, status, receipt_type FROM digital_receipts WHERE id = $1 FOR UPDATE`,
      [receiptId]
    );
    if (!receiptRows.length) throw new Error('RECEIPT_NOT_FOUND');
    if (receiptRows[0].receipt_type === 'INVOICE') throw new Error('INVALID_RECEIPT_TYPE');
    if (receiptRows[0].status !== 'DRAFT') throw new Error('RECEIPT_LOCKED');

    const { rows: maxRows } = await client.query(
      `SELECT COALESCE(MAX(line_no), 0) AS max_line FROM digital_receipt_items WHERE receipt_id = $1`,
      [receiptId]
    );
    let lineNo = Number(maxRows[0].max_line);

    for (const item of items) {
      lineNo += 1;
      await client.query(
        `
        INSERT INTO digital_receipt_items (
          id, receipt_id, line_no, item_name, brand_model, serial_number,
          asset_tag, qty, unit, item_condition, accessories, note
        )
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
        `,
        [
          crypto.randomUUID(),
          receiptId,
          lineNo,
          item.item_name,
          item.brand_model || null,
          item.serial_number || null,
          item.asset_tag || null,
          Number(item.qty || 1),
          item.unit || 'UNIT',
          item.item_condition || 'BAIK',
          item.accessories || null,
          item.note || null,
        ]
      );
    }

    const { rows: summaryRows } = await client.query(
      `
      UPDATE digital_receipts r
      SET item_count = sub.cnt, updated_at = NOW()
      FROM (
        SELECT COALESCE(SUM(qty), 0)::int AS cnt
        FROM digital_receipt_items
        WHERE receipt_id = $1
      ) sub
      WHERE r.id = $1
      RETURNING item_count, total_amount
      `,
      [receiptId]
    );

    await writeLog(client, {
      receiptId,
      actorUserId,
      action: 'ITEMS_ADDED',
      ipAddress,
      metaJson: { added_count: items.length },
    });

    await client.query('COMMIT');
    return summaryRows[0];
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

const MAX_BULK_INVOICES = 500;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidIsoDate(val) {
  if (val === null || val === undefined || String(val).trim() === '') return true;
  const s = String(val).trim();
  if (!ISO_DATE_RE.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function normalizeAndValidateInvoices(invoices) {
  if (!Array.isArray(invoices) || invoices.length === 0) {
    throw new Error('EMPTY_INVOICES');
  }
  if (invoices.length > MAX_BULK_INVOICES) {
    throw new Error('TOO_MANY_INVOICES');
  }

  const seenInPayload = new Set();
  const errors = [];
  const normalized = [];

  invoices.forEach((inv, idx) => {
    const rowNum = idx + 1;
    if (!inv || typeof inv !== 'object') {
      errors.push(`Baris ${rowNum}: format objek tidak valid`);
      return;
    }

    const custCd = String(inv.cust_cd ?? '').trim();
    const custNm = String(inv.cust_nm ?? '').trim();
    const noInvoice = String(inv.no_invoice ?? '').trim();
    const nominal = Number(inv.nominal);

    if (!custCd) errors.push(`Baris ${rowNum}: cust_cd wajib diisi`);
    if (!noInvoice) errors.push(`Baris ${rowNum}: no_invoice wajib diisi`);
    if (!Number.isFinite(nominal) || nominal <= 0) {
      errors.push(`Baris ${rowNum}: nominal harus angka > 0`);
    }

    if (custCd && noInvoice) {
      const key = `${custCd.toLowerCase()}::${noInvoice.toLowerCase()}`;
      if (seenInPayload.has(key)) {
        errors.push(`Baris ${rowNum}: duplikat no_invoice "${noInvoice}" untuk cust "${custCd}"`);
      }
      seenInPayload.add(key);
    }

    if (!isValidIsoDate(inv.invoice_date)) {
      errors.push(`Baris ${rowNum}: invoice_date harus YYYY-MM-DD`);
    }
    if (!isValidIsoDate(inv.due_date)) {
      errors.push(`Baris ${rowNum}: due_date harus YYYY-MM-DD`);
    }

    normalized.push({
      cust_cd: custCd.slice(0, 50),
      cust_nm: custNm.slice(0, 150),
      no_invoice: noInvoice.slice(0, 80),
      invoice_date: inv.invoice_date ? String(inv.invoice_date).trim() : null,
      due_date: inv.due_date ? String(inv.due_date).trim() : null,
      no_bpb: inv.no_bpb ? String(inv.no_bpb).trim().slice(0, 80) : null,
      no_faktur_pajak: inv.no_faktur_pajak ? String(inv.no_faktur_pajak).trim().slice(0, 80) : null,
      nominal,
      note: inv.note ? String(inv.note).trim().slice(0, 500) : null,
      extra_data:
        inv.extra_data && typeof inv.extra_data === 'object' && !Array.isArray(inv.extra_data)
          ? inv.extra_data
          : {},
    });
  });

  if (errors.length > 0) {
    const err = new Error('INVALID_INVOICE_ROWS');
    err.code = 'INVALID_INVOICE_ROWS';
    err.details = errors.slice(0, 20);
    throw err;
  }

  return normalized;
}

async function bulkInsertInvoices(receiptId, invoices, actorUserId, ipAddress) {
  const validInvoices = normalizeAndValidateInvoices(invoices);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { rows: receiptRows } = await client.query(
      `SELECT id, status, receipt_type, sender_user_id FROM digital_receipts WHERE id = $1 FOR UPDATE`,
      [receiptId]
    );
    if (!receiptRows.length) throw new Error('RECEIPT_NOT_FOUND');
    if (receiptRows[0].receipt_type !== 'INVOICE') throw new Error('INVALID_RECEIPT_TYPE');
    if (receiptRows[0].status !== 'DRAFT') throw new Error('RECEIPT_LOCKED');
    if (actorUserId && String(receiptRows[0].sender_user_id) !== String(actorUserId)) {
      throw new Error('FORBIDDEN_RECEIPT_OWNER');
    }

    // Tolak jika ada no_invoice yang sudah ada di receipt ini (lebih aman daripada diam-diam di-skip)
    const invoiceNumbers = validInvoices.map((r) => r.no_invoice);
    const { rows: existingRows } = await client.query(
      `SELECT no_invoice FROM digital_receipt_invoices WHERE receipt_id = $1 AND no_invoice = ANY($2::text[])`,
      [receiptId, invoiceNumbers]
    );
    if (existingRows.length > 0) {
      const err = new Error('DUPLICATE_INVOICE_IN_RECEIPT');
      err.code = 'DUPLICATE_INVOICE_IN_RECEIPT';
      err.details = existingRows.map((r) => r.no_invoice);
      throw err;
    }

    const { rows: maxRows } = await client.query(
      `SELECT COALESCE(MAX(line_no), 0) AS max_line FROM digital_receipt_invoices WHERE receipt_id = $1`,
      [receiptId]
    );
    let lineNo = Number(maxRows[0].max_line);
    let insertedCount = 0;

    const chunkSize = 200;
    for (let i = 0; i < validInvoices.length; i += chunkSize) {
      const chunk = validInvoices.slice(i, i + chunkSize);
      const values = [];
      const placeholders = [];

      chunk.forEach((inv, idx) => {
        lineNo += 1;
        const base = idx * 13;
        values.push(
          crypto.randomUUID(),
          receiptId,
          lineNo,
          inv.cust_cd,
          inv.cust_nm,
          inv.no_invoice,
          inv.invoice_date,
          inv.due_date,
          inv.no_bpb,
          inv.no_faktur_pajak,
          inv.nominal,
          inv.note,
          JSON.stringify(inv.extra_data)
        );
        placeholders.push(
          `($${base + 1},$${base + 2},$${base + 3},NOW(),$${base + 4},$${base + 5},$${base + 6},$${base + 7},$${base + 8},$${base + 9},$${base + 10},$${base + 11},$${base + 12},$${base + 13}::jsonb)`
        );
      });

      const { rowCount } = await client.query(
        `
        INSERT INTO digital_receipt_invoices (
          id, receipt_id, line_no, tanggal, cust_cd, cust_nm, no_invoice,
          invoice_date, due_date, no_bpb, no_faktur_pajak, nominal, note, extra_data
        )
        VALUES ${placeholders.join(',')}
        `,
        values
      );
      insertedCount += rowCount || 0;
    }

    const { rows: summaryRows } = await client.query(
      `
      UPDATE digital_receipts r
      SET
        item_count = sub.cnt,
        total_amount = sub.total_nominal,
        updated_at = NOW()
      FROM (
        SELECT
          COUNT(*)::int AS cnt,
          COALESCE(SUM(nominal), 0) AS total_nominal
        FROM digital_receipt_invoices
        WHERE receipt_id = $1
      ) sub
      WHERE r.id = $1
      RETURNING item_count, total_amount
      `,
      [receiptId]
    );

    await writeLog(client, {
      receiptId,
      actorUserId,
      action: 'BULK_IMPORTED',
      ipAddress,
      metaJson: {
        imported_count: insertedCount,
        summary: summaryRows[0],
      },
    });

    await client.query('COMMIT');
    return summaryRows[0];
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function confirmReceipt(receiptId, actorUserId, { signatureReceiverPath, decisions = [], note }, ipAddress, userAgent) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { rows: receiptRows } = await client.query(
      `SELECT * FROM digital_receipts WHERE id = $1 FOR UPDATE`,
      [receiptId]
    );
    if (!receiptRows.length) throw new Error('RECEIPT_NOT_FOUND');

    const receipt = receiptRows[0];
    if (String(receipt.receiver_user_id) !== String(actorUserId)) throw new Error('FORBIDDEN_RECEIVER');
    if (!['PENDING_SIGN', 'PARTIAL'].includes(receipt.status)) throw new Error('INVALID_STATUS');

    const targetTable =
      receipt.receipt_type === 'INVOICE' ? 'digital_receipt_invoices' : 'digital_receipt_items';

    const allowedLineStatuses = new Set(['PENDING', 'ACCEPTED', 'REJECTED', 'RETURNED']);

    for (const item of decisions) {
      if (!item?.id || !allowedLineStatuses.has(item.status)) continue;
      await client.query(
        `
        UPDATE ${targetTable}
        SET
          status = $1,
          note = COALESCE($2, note),
          verified_at = NOW()
        WHERE id = $3 AND receipt_id = $4
        `,
        [item.status, item.note ?? null, item.id, receiptId]
      );
    }

    const { rows: statusRows } = await client.query(
      `
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE status = 'PENDING')::int AS pending_cnt
      FROM ${targetTable}
      WHERE receipt_id = $1
      `,
      [receiptId]
    );

    const totalLines = statusRows[0].total;
    const pendingCnt = statusRows[0].pending_cnt;
    if (totalLines === 0) throw new Error('RECEIPT_HAS_NO_LINES');

    const hasPending = pendingCnt > 0;
    const nextStatus = hasPending ? 'PARTIAL' : 'COMPLETED';
    const isCompleted = nextStatus === 'COMPLETED';

    const finalSignaturePath = signatureReceiverPath || receipt.signature_receiver_path;
    if (isCompleted && !finalSignaturePath) {
      throw new Error('SIGNATURE_REQUIRED');
    }

    const { rows: updatedRows } = await client.query(
      `
      UPDATE digital_receipts
      SET
        status = $1,
        signature_receiver_path = COALESCE($2, signature_receiver_path),
        signed_by_user_id = CASE WHEN $6::boolean THEN $3 ELSE signed_by_user_id END,
        signed_ip = CASE WHEN $6::boolean THEN $4 ELSE signed_ip END,
        signed_ua = CASE WHEN $6::boolean THEN $5 ELSE signed_ua END,
        signed_at = CASE WHEN $6::boolean THEN NOW() ELSE signed_at END,
        note = COALESCE($7, note),
        updated_at = NOW()
      WHERE id = $8
      RETURNING *
      `,
      [
        nextStatus,
        signatureReceiverPath || null,
        actorUserId,
        ipAddress || null,
        userAgent || null,
        isCompleted,
        note ?? null,
        receiptId,
      ]
    );

    await writeLog(client, {
      receiptId,
      actorUserId,
      action: isCompleted ? 'COMPLETED' : 'PARTIAL_SIGNED',
      ipAddress,
      metaJson: { decisions_count: decisions.length, status: nextStatus },
    });

    await client.query('COMMIT');
    return updatedRows[0];
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function voidReceipt(receiptId, actorUserId, voidReason, ipAddress) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { rows } = await client.query(
      `SELECT * FROM digital_receipts WHERE id = $1 FOR UPDATE`,
      [receiptId]
    );
    if (!rows.length) throw new Error('RECEIPT_NOT_FOUND');
    if (rows[0].status === 'COMPLETED') throw new Error('ALREADY_COMPLETED');
    if (rows[0].status === 'VOID') throw new Error('ALREADY_VOID');

    const { rows: updated } = await client.query(
      `
      UPDATE digital_receipts
      SET
        status = 'VOID',
        void_reason = $2,
        voided_by_user_id = $3,
        voided_at = NOW(),
        updated_at = NOW()
      WHERE id = $1
      RETURNING *
      `,
      [receiptId, voidReason, actorUserId]
    );

    await writeLog(client, {
      receiptId,
      actorUserId,
      action: 'VOIDED',
      ipAddress,
      metaJson: { void_reason: voidReason },
    });

    await client.query('COMMIT');
    return updated[0];
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

module.exports = {
  listReceipts,
  getReceiptDetail,
  createReceipt,
  sendToReceiver,
  addItems,
  bulkInsertInvoices,
  confirmReceipt,
  voidReceipt,
};