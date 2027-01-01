-- 0010_alu_zinc.sql
-- Adds the Alu Zinc product line (0.20mm) to the staff portal.
--  * ADMIN-ONLY stock book: aluzinc_inventory + aluzinc_stock_in (same rules as Stone inventory),
--    seeded with the 23 Dec 2026 initial stock: Black 10, Nut Brown 10, Beige 11 bundles
--    (cost ₦43,000 / selling ₦53,000 per bundle). Opening 0 + Stock-In rows dated 2026-12-23,
--    so the Stock-In history and the running balance both show 10 / 10 / 11.
--  * Proforma Invoices: new category "Alu Zinc" (key alu-zinc), numbering starts at 48001,
--    with the 3 Alu Zinc 0.20mm items at the locked SELLING price ₦53,000 / bundle.
--  * Sales: sales_records.category may now also be 'aluzinc' (table rebuilt, all rows, indexes and
--    the sales audit log preserved). "From store" Alu Zinc sales deduct from the stock book.
-- Idempotent: deterministic ids + INSERT OR IGNORE for seed rows.

-- ---------------------------------------------------------------- stock book (ADMIN-ONLY)
CREATE TABLE IF NOT EXISTS aluzinc_inventory (
  id TEXT PRIMARY KEY,
  sku TEXT NOT NULL UNIQUE,
  product TEXT NOT NULL,
  colour TEXT,
  grade TEXT,                              -- gauge, e.g. 0.20mm
  unit TEXT,                               -- bundle
  opening_qty REAL,                        -- NULL = not counted yet ("Not counted")
  reorder_level REAL,
  cost_price REAL,
  selling_price REAL,
  count_date TEXT,                         -- ISO YYYY-MM-DD of the physical count behind opening_qty (NULL = no reset)
  notes TEXT,
  updated_by_username TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS aluzinc_stock_in (
  id TEXT PRIMARY KEY,
  entry_date TEXT NOT NULL,                -- ISO YYYY-MM-DD
  supplier TEXT,
  product TEXT NOT NULL,
  colour TEXT,
  grade TEXT,
  qty REAL NOT NULL,
  unit_cost REAL,
  line_total REAL,                         -- qty x unit_cost
  notes TEXT,
  is_voided INTEGER NOT NULL DEFAULT 0 CHECK (is_voided IN (0, 1)),
  void_reason TEXT,
  created_by_username TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_aluzinc_stock_in_date ON aluzinc_stock_in(entry_date);
CREATE INDEX IF NOT EXISTS idx_aluzinc_stock_in_item ON aluzinc_stock_in(product, colour, grade);

INSERT OR IGNORE INTO aluzinc_inventory (id, sku, product, colour, grade, unit, opening_qty, reorder_level, cost_price, selling_price, count_date, notes) VALUES
  ('AZ-01', 'AZ-01', 'Alu Zinc', 'Black', '0.20mm', 'bundle', 0, NULL, 43000, 53000, NULL, 'Alu Zinc 0.20mm - Black | Initial stock 10 bundles received 23 Dec 2026 (see Stock-In log)'),
  ('AZ-02', 'AZ-02', 'Alu Zinc', 'Nut Brown', '0.20mm', 'bundle', 0, NULL, 43000, 53000, NULL, 'Alu Zinc 0.20mm - Nut Brown | Initial stock 10 bundles received 23 Dec 2026 (see Stock-In log)'),
  ('AZ-03', 'AZ-03', 'Alu Zinc', 'Beige', '0.20mm', 'bundle', 0, NULL, 43000, 53000, NULL, 'Alu Zinc 0.20mm - Beige | Initial stock 11 bundles received 23 Dec 2026 (see Stock-In log)');

INSERT OR IGNORE INTO aluzinc_stock_in (id, entry_date, supplier, product, colour, grade, qty, unit_cost, line_total, notes, created_by_username) VALUES
  ('azin-init-black', '2026-12-23', NULL, 'Alu Zinc', 'Black', '0.20mm', 10, 43000, 430000, 'Initial stock entry — Alu Zinc 0.20mm', 'system'),
  ('azin-init-nutbrown', '2026-12-23', NULL, 'Alu Zinc', 'Nut Brown', '0.20mm', 10, 43000, 430000, 'Initial stock entry — Alu Zinc 0.20mm', 'system'),
  ('azin-init-beige', '2026-12-23', NULL, 'Alu Zinc', 'Beige', '0.20mm', 11, 43000, 473000, 'Initial stock entry — Alu Zinc 0.20mm', 'system');

-- stock_audit_log: allow Alu Zinc entity types (rebuilt, rows preserved).
CREATE TABLE IF NOT EXISTS stock_audit_log_new (
  id TEXT PRIMARY KEY,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('stone_sku', 'gutter_sku', 'aluzinc_sku', 'stone_in', 'gutter_in', 'aluzinc_in', 'ledger_sale')),
  entity_id TEXT NOT NULL,
  action TEXT NOT NULL,
  actor_username TEXT NOT NULL,
  changes_json TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
INSERT OR IGNORE INTO stock_audit_log_new (id, entity_type, entity_id, action, actor_username, changes_json, created_at)
  SELECT id, entity_type, entity_id, action, actor_username, changes_json, created_at FROM stock_audit_log;
DROP TABLE stock_audit_log;
ALTER TABLE stock_audit_log_new RENAME TO stock_audit_log;
CREATE INDEX IF NOT EXISTS idx_stock_audit_entity ON stock_audit_log(entity_type, entity_id, created_at DESC);

INSERT OR IGNORE INTO stock_audit_log (id, entity_type, entity_id, action, actor_username, changes_json) VALUES
  ('az-seed-sku-black', 'aluzinc_sku', 'AZ-01', 'created', 'system', '{"sku":"AZ-01","product":"Alu Zinc","colour":"Black","grade":"0.20mm","unit":"bundle","cost_price":43000,"selling_price":53000}'),
  ('az-seed-sku-nutbrown', 'aluzinc_sku', 'AZ-02', 'created', 'system', '{"sku":"AZ-02","product":"Alu Zinc","colour":"Nut Brown","grade":"0.20mm","unit":"bundle","cost_price":43000,"selling_price":53000}'),
  ('az-seed-sku-beige', 'aluzinc_sku', 'AZ-03', 'created', 'system', '{"sku":"AZ-03","product":"Alu Zinc","colour":"Beige","grade":"0.20mm","unit":"bundle","cost_price":43000,"selling_price":53000}'),
  ('az-seed-in-black', 'aluzinc_in', 'azin-init-black', 'created', 'system', '{"entry_date":"2026-12-23","qty":10,"unit_cost":43000,"notes":"Initial stock entry — Alu Zinc 0.20mm"}'),
  ('az-seed-in-nutbrown', 'aluzinc_in', 'azin-init-nutbrown', 'created', 'system', '{"entry_date":"2026-12-23","qty":10,"unit_cost":43000,"notes":"Initial stock entry — Alu Zinc 0.20mm"}'),
  ('az-seed-in-beige', 'aluzinc_in', 'azin-init-beige', 'created', 'system', '{"entry_date":"2026-12-23","qty":11,"unit_cost":43000,"notes":"Initial stock entry — Alu Zinc 0.20mm"}');

-- ---------------------------------------------------------------- proforma invoices
INSERT OR IGNORE INTO categories (key, label, next_number, default_service, default_gauge, default_specs, default_colour, turnaround_hours) VALUES
  ('alu-zinc', 'Alu Zinc', 48001, 'Supply And Installation Of Alu Zinc', '0.20mm', '', 'Black', 12);

INSERT OR IGNORE INTO price_items (id, category_key, name, unit, unit_price, active, sort_order) VALUES
  ('az-020-black', 'alu-zinc', 'Alu Zinc 0.20mm - Black', 'bundle', 53000, 1, 10),
  ('az-020-nutbrown', 'alu-zinc', 'Alu Zinc 0.20mm - Nut Brown', 'bundle', 53000, 1, 20),
  ('az-020-beige', 'alu-zinc', 'Alu Zinc 0.20mm - Beige', 'bundle', 53000, 1, 30);

-- ---------------------------------------------------------------- sales category 'aluzinc'
-- Rebuild sales_records with the widened CHECK. Child rows (sales_audit_log, receipts.sale_id) are
-- copied aside first and restored afterwards so nothing is lost when the old table is dropped.
PRAGMA defer_foreign_keys = on;

CREATE TABLE sales_audit_log_bak_0010 AS SELECT * FROM sales_audit_log;
CREATE TABLE receipts_sale_link_bak_0010 AS SELECT id, sale_id FROM receipts WHERE sale_id IS NOT NULL;
DROP TABLE sales_audit_log;

CREATE TABLE sales_records_new (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL CHECK (category IN ('stone', 'aluminium', 'gutter', 'aluzinc')),
  sale_date TEXT,                          -- ISO YYYY-MM-DD
  pi_number TEXT,                          -- Proforma Invoice number (text, as in the sales book)
  invoice_id TEXT REFERENCES invoices(id) ON DELETE SET NULL,
  customer_name TEXT,
  customer_phone TEXT,
  supplier TEXT,                           -- aluminium only
  product_or_item TEXT,
  colour TEXT,
  grade TEXT,                              -- stone / aluminium / aluzinc (gauge)
  source TEXT,                             -- 'From store' / 'Bought in' (stone / gutter / aluzinc)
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
INSERT INTO sales_records_new SELECT * FROM sales_records;
DROP TABLE sales_records;
ALTER TABLE sales_records_new RENAME TO sales_records;

CREATE INDEX IF NOT EXISTS idx_sales_records_cat_date ON sales_records(category, sale_date DESC);
CREATE INDEX IF NOT EXISTS idx_sales_records_status ON sales_records(status);
CREATE INDEX IF NOT EXISTS idx_sales_records_sold_by ON sales_records(sold_by);
CREATE INDEX IF NOT EXISTS idx_sales_records_pi ON sales_records(pi_number);
CREATE INDEX IF NOT EXISTS idx_sales_records_invoice ON sales_records(invoice_id);
CREATE INDEX IF NOT EXISTS idx_sales_records_voided ON sales_records(is_voided);

CREATE TABLE sales_audit_log (
  id TEXT PRIMARY KEY,
  sale_id TEXT NOT NULL REFERENCES sales_records(id) ON DELETE CASCADE,
  action TEXT NOT NULL CHECK (action IN ('created', 'updated', 'voided', 'restored', 'imported')),
  actor_username TEXT NOT NULL,
  changes_json TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
INSERT INTO sales_audit_log (id, sale_id, action, actor_username, changes_json, created_at)
  SELECT id, sale_id, action, actor_username, changes_json, created_at FROM sales_audit_log_bak_0010;
CREATE INDEX IF NOT EXISTS idx_sales_audit_sale ON sales_audit_log(sale_id, created_at DESC);

UPDATE receipts SET sale_id = (SELECT b.sale_id FROM receipts_sale_link_bak_0010 b WHERE b.id = receipts.id)
  WHERE id IN (SELECT id FROM receipts_sale_link_bak_0010);

DROP TABLE sales_audit_log_bak_0010;
DROP TABLE receipts_sale_link_bak_0010;
