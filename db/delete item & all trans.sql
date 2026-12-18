BEGIN;

DELETE FROM t_transaksi_detail;
DELETE FROM t_transaksi;

DELETE FROM t_trans_receipt_detail;
DELETE FROM t_trans_receipt;

DELETE FROM t_retur_sales_detail;
DELETE FROM t_retur_sales;

DELETE FROM t_retur_receipt_detail;
DELETE FROM t_retur_receipt;

DELETE FROM m_item;

COMMIT;