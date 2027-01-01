-- 0012_receipt_allocations.sql
-- Multi-PI allocation for E-Receipts (23 Dec 2026).
--
-- One combined client payment can settle two or more separate Proforma Invoices
-- (e.g. a roofing sheet PI and a water collector PI). receipt_allocations stores every
-- PI covered by such a receipt and the exact amount applied to it.
--
--   * Single-PI receipts: unchanged (receipts.invoice_id set, receipts.pi_number = that PI,
--     no receipt_allocations rows).
--   * Multi-PI receipts: receipts.invoice_id = NULL (so queries keyed on receipts.invoice_id
--     never count the whole combined amount against one PI), receipts.pi_number =
--     comma-separated PI numbers (e.g. '38003, 67933'), one receipt_allocations row per PI.
--
-- deposits: 0011 allowed only ONE deposit row per receipt (unique index on receipt_id).
-- A multi-PI receipt mirrors one deposit row per allocated PI, so the single-column
-- unique index is replaced by a composite unique index on (receipt_id, invoice_id).

DROP INDEX IF EXISTS idx_deposits_receipt_id;
CREATE UNIQUE INDEX IF NOT EXISTS idx_deposits_receipt_invoice
  ON deposits(receipt_id, invoice_id)
  WHERE receipt_id IS NOT NULL AND invoice_id IS NOT NULL;
-- Look-ups of every deposit mirrored from one receipt.
CREATE INDEX IF NOT EXISTS idx_deposits_receipt_lookup ON deposits(receipt_id) WHERE receipt_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS receipt_allocations (
  id TEXT PRIMARY KEY,
  receipt_id TEXT NOT NULL REFERENCES receipts(id) ON DELETE CASCADE,
  invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE RESTRICT,
  pi_number TEXT NOT NULL,
  category_name TEXT NOT NULL DEFAULT '',
  pi_total REAL NOT NULL DEFAULT 0,
  previously_paid REAL NOT NULL DEFAULT 0,
  amount_applied REAL NOT NULL,
  balance_after REAL NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(receipt_id, invoice_id)
);
CREATE INDEX IF NOT EXISTS idx_receipt_allocations_invoice ON receipt_allocations(invoice_id);
