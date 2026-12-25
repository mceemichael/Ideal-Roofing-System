-- 0009_receipts.sql
-- E-Receipts for the staff portal (Ideal Roofing System).
-- Atomic 5-digit sequential receipt numbers starting fresh at 10001.
-- Selling / payment amounts only — NO cost prices and NO warehouse stock quantities.

CREATE TABLE IF NOT EXISTS receipt_sequence (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  next_number INTEGER NOT NULL DEFAULT 10001
);

INSERT OR IGNORE INTO receipt_sequence (id, next_number) VALUES (1, 10001);

CREATE TABLE IF NOT EXISTS receipts (
  id TEXT PRIMARY KEY,
  receipt_number TEXT NOT NULL UNIQUE,
  receipt_date TEXT NOT NULL,                 -- ISO YYYY-MM-DD

  -- Optional source links
  pi_number TEXT,
  invoice_id TEXT REFERENCES invoices(id) ON DELETE SET NULL,
  sale_id TEXT REFERENCES sales_records(id) ON DELETE SET NULL,
  deposit_id TEXT REFERENCES deposits(id) ON DELETE SET NULL,

  customer_name TEXT NOT NULL,
  customer_phone TEXT,
  customer_address TEXT,

  description TEXT NOT NULL,                  -- concise summary of what the payment covers
  items_json TEXT,                            -- optional JSON array of { name, qty, unit, unitPrice, amount }

  total_order_amount REAL NOT NULL,
  amount_paid_now REAL NOT NULL,
  total_paid_to_date REAL NOT NULL,
  balance_remaining REAL NOT NULL,

  amount_in_words TEXT NOT NULL,
  payment_method TEXT NOT NULL,
  payment_reference TEXT,
  payment_status TEXT NOT NULL CHECK (payment_status IN ('PAID', 'PART PAID')),

  received_by TEXT NOT NULL,
  notes TEXT,

  verify_token TEXT NOT NULL UNIQUE,

  is_voided INTEGER NOT NULL DEFAULT 0 CHECK (is_voided IN (0, 1)),
  void_reason TEXT,
  voided_by_username TEXT,
  voided_at TEXT,

  created_by_user_id TEXT,
  created_by_username TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_receipts_date ON receipts(receipt_date DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_receipts_pi ON receipts(pi_number);
CREATE INDEX IF NOT EXISTS idx_receipts_invoice ON receipts(invoice_id);
CREATE INDEX IF NOT EXISTS idx_receipts_sale ON receipts(sale_id);
CREATE INDEX IF NOT EXISTS idx_receipts_deposit ON receipts(deposit_id);
CREATE INDEX IF NOT EXISTS idx_receipts_voided ON receipts(is_voided);
