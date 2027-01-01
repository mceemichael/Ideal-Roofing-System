-- 0005_sales_records.sql
-- Sales recording for the staff portal (Stone / Aluminium / Gutter sales),
-- mirroring the columns of the staff sales book (sales_book.xlsx).
-- Selling prices ONLY — no cost prices, profit margins or warehouse stock counts.

CREATE TABLE IF NOT EXISTS sales_records (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL CHECK (category IN ('stone', 'aluminium', 'gutter')),
  sale_date TEXT,                          -- ISO YYYY-MM-DD
  pi_number TEXT,                          -- Proforma Invoice number (text, as in the sales book)
  invoice_id TEXT REFERENCES invoices(id) ON DELETE SET NULL,
  customer_name TEXT,
  customer_phone TEXT,
  supplier TEXT,                           -- aluminium only
  product_or_item TEXT,
  colour TEXT,
  grade TEXT,                              -- stone / aluminium
  source TEXT,                             -- 'From store' / 'Bought in' (stone / gutter)
  qty REAL,
  list_price REAL,
  discount REAL NOT NULL DEFAULT 0,
  unit_price REAL,                         -- List Price - Discount (unless typed over)
  amount REAL,                             -- Qty x Unit Price (unless typed over)
  amount_paid REAL NOT NULL DEFAULT 0,
  balance REAL,                            -- Amount Paid - Amount (negative = client still owes), as in the sales book
  paid_by TEXT,
  status TEXT,                             -- Unpaid / Part Paid / Paid / Delivered / Installed / Cancelled / Not Delivered ...
  sold_by TEXT,
  note TEXT,
  is_voided INTEGER NOT NULL DEFAULT 0 CHECK (is_voided IN (0, 1)),
  void_reason TEXT,
  voided_at TEXT,
  voided_by_username TEXT,
  -- Import bookkeeping for rows copied from sales_book.xlsx
  import_source TEXT,
  import_notes TEXT,
  created_by_user_id TEXT,
  created_by_username TEXT,
  updated_by_user_id TEXT,
  updated_by_username TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_sales_records_cat_date ON sales_records(category, sale_date DESC);
CREATE INDEX IF NOT EXISTS idx_sales_records_status ON sales_records(status);
CREATE INDEX IF NOT EXISTS idx_sales_records_sold_by ON sales_records(sold_by);
CREATE INDEX IF NOT EXISTS idx_sales_records_pi ON sales_records(pi_number);
CREATE INDEX IF NOT EXISTS idx_sales_records_invoice ON sales_records(invoice_id);
CREATE INDEX IF NOT EXISTS idx_sales_records_voided ON sales_records(is_voided);

-- Who added, edited, voided or restored each sale record (visible to Admin).
CREATE TABLE IF NOT EXISTS sales_audit_log (
  id TEXT PRIMARY KEY,
  sale_id TEXT NOT NULL REFERENCES sales_records(id) ON DELETE CASCADE,
  action TEXT NOT NULL CHECK (action IN ('created', 'updated', 'voided', 'restored', 'imported')),
  actor_username TEXT NOT NULL,
  changes_json TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_sales_audit_sale ON sales_audit_log(sale_id, created_at DESC);
