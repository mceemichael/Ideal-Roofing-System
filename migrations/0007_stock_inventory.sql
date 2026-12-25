-- 0007_stock_inventory.sql
-- ADMIN-ONLY Stock Book for the staff portal (stone + gutter/accessory warehouse stock).
-- These tables hold warehouse stock counts, restock logs and COST prices.
-- They are only ever read or written through /api/staff/stock/* and /staff/stock/,
-- which require an authenticated user with role = 'admin'. Staff users (Folake, Jennifer)
-- must never receive any data from these tables.

-- Stone-coated inventory (one row per SKU = Product + Colour + Grade)
CREATE TABLE IF NOT EXISTS stone_inventory (
  id TEXT PRIMARY KEY,
  sku TEXT NOT NULL UNIQUE,
  product TEXT NOT NULL,
  colour TEXT,
  grade TEXT,
  unit TEXT,                               -- sqm (tiles) or pc (flatsheet, ridges, bargeboard)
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

-- Stone deliveries / receipts ("Stone In")
CREATE TABLE IF NOT EXISTS stone_stock_in (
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

CREATE INDEX IF NOT EXISTS idx_stone_stock_in_date ON stone_stock_in(entry_date);
CREATE INDEX IF NOT EXISTS idx_stone_stock_in_item ON stone_stock_in(product, colour, grade);

-- Gutter / water collector + accessory inventory (one row per SKU)
CREATE TABLE IF NOT EXISTS gutter_inventory (
  id TEXT PRIMARY KEY,
  sku TEXT NOT NULL UNIQUE,
  item TEXT NOT NULL,
  tracks_colour INTEGER NOT NULL DEFAULT 1 CHECK (tracks_colour IN (0, 1)), -- 0 = accessories counted as one total (Black + N/A)
  unit TEXT,
  opening_black REAL,                      -- accessories: the single opening total; NULL = not counted
  opening_white REAL,
  reorder_level REAL,
  cost_price REAL,
  selling_price REAL,
  count_date TEXT,                         -- ISO YYYY-MM-DD (NULL = no reset)
  notes TEXT,
  updated_by_username TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Gutter deliveries / receipts ("Gutter In")
CREATE TABLE IF NOT EXISTS gutter_stock_in (
  id TEXT PRIMARY KEY,
  entry_date TEXT NOT NULL,                -- ISO YYYY-MM-DD
  supplier TEXT,
  item TEXT NOT NULL,
  colour TEXT CHECK (colour IS NULL OR colour IN ('Black', 'White', 'N/A')),
  qty REAL NOT NULL,
  unit_cost REAL,
  line_total REAL,
  notes TEXT,
  is_voided INTEGER NOT NULL DEFAULT 0 CHECK (is_voided IN (0, 1)),
  void_reason TEXT,
  created_by_username TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_gutter_stock_in_date ON gutter_stock_in(entry_date);
CREATE INDEX IF NOT EXISTS idx_gutter_stock_in_item ON gutter_stock_in(item, colour);

-- Historical stock-deduction sales copied from the warehouse workbook's own Stone Sales / Gutter Sales
-- sheets (reconciled against official PIs and Chibuzo's corrections). Only the fields needed to
-- deduct stock are kept. Portal-entered sales (sales_records with import_source IS NULL) are added live.
CREATE TABLE IF NOT EXISTS stock_ledger_sales (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL CHECK (category IN ('stone', 'gutter')),
  sale_date TEXT,                          -- ISO YYYY-MM-DD
  pi_number TEXT,
  customer_name TEXT,
  product_or_item TEXT,
  colour TEXT,
  grade TEXT,
  source TEXT,                             -- only 'From store' deducts stock
  qty REAL,
  note TEXT,
  import_source TEXT,                      -- e.g. 'Stone Sales!row 41' in the warehouse workbook
  is_voided INTEGER NOT NULL DEFAULT 0 CHECK (is_voided IN (0, 1)),
  void_reason TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_stock_ledger_cat_date ON stock_ledger_sales(category, sale_date);

-- Who changed what in the stock book (Admin only).
CREATE TABLE IF NOT EXISTS stock_audit_log (
  id TEXT PRIMARY KEY,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('stone_sku', 'gutter_sku', 'stone_in', 'gutter_in', 'ledger_sale')),
  entity_id TEXT NOT NULL,
  action TEXT NOT NULL,
  actor_username TEXT NOT NULL,
  changes_json TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_stock_audit_entity ON stock_audit_log(entity_type, entity_id, created_at DESC);
