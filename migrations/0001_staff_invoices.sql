-- 0001_staff_invoices.sql
-- Dedicated Cloudflare D1 schema for Ideal Roofing System staff proforma invoice portal.
-- Selling prices ONLY — private warehouse stock and cost prices are never stored here.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'staff')),
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS categories (
  key TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  next_number INTEGER NOT NULL CHECK (next_number > 0),
  default_service TEXT NOT NULL,
  default_gauge TEXT NOT NULL DEFAULT '',
  default_specs TEXT NOT NULL DEFAULT '',
  default_colour TEXT NOT NULL DEFAULT '',
  turnaround_hours INTEGER NOT NULL DEFAULT 12
);

-- Seed the 4 categories with the approved 5-digit starting invoice numbers
INSERT OR IGNORE INTO categories (key, label, next_number, default_service, default_gauge, default_specs, default_colour, turnaround_hours) VALUES
  ('stone-coated', 'Stone-coated', 38001, 'Supply And Installation Of Stone Coated', '0.55mm', 'New Zealand Standard', 'Black', 12),
  ('aluminium', 'Aluminium', 28001, 'Supply and Installation Aluminium', '0.70mm Caliper Grade', 'Oven Baked Aluminium', 'Black', 12),
  ('water-collector', 'Water Collector', 67933, 'Supply And Installation', '', '', 'Unspecified', 12),
  ('roof-paint', 'Roof_paint', 37107, 'Supply And Painting Of Roof', '', '', 'Black', 60);

CREATE TABLE IF NOT EXISTS price_items (
  id TEXT PRIMARY KEY,
  category_key TEXT NOT NULL REFERENCES categories(key) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  unit TEXT NOT NULL,
  unit_price INTEGER NOT NULL CHECK (unit_price >= 0),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_price_items_cat_active ON price_items(category_key, active, sort_order);

CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY,
  invoice_number INTEGER NOT NULL,
  category_key TEXT NOT NULL REFERENCES categories(key) ON DELETE RESTRICT,
  issue_date TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  customer_location TEXT NOT NULL DEFAULT '',
  customer_state TEXT NOT NULL DEFAULT '',
  customer_phone TEXT NOT NULL DEFAULT '',
  service_desc TEXT NOT NULL DEFAULT '',
  gauge TEXT NOT NULL DEFAULT '',
  further_specs TEXT NOT NULL DEFAULT '',
  colour TEXT NOT NULL DEFAULT '',
  prepared_by TEXT NOT NULL,
  created_by_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  subtotal INTEGER NOT NULL CHECK (subtotal >= 0),
  discount_type TEXT NOT NULL DEFAULT 'none' CHECK (discount_type IN ('none', 'fixed', 'percent')),
  discount_value REAL NOT NULL DEFAULT 0 CHECK (discount_value >= 0),
  discount_amount INTEGER NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  total_cost INTEGER NOT NULL CHECK (total_cost >= 0),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'void')),
  void_reason TEXT,
  voided_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(category_key, invoice_number)
);

CREATE INDEX IF NOT EXISTS idx_invoices_cat_created ON invoices(category_key, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_invoices_number ON invoices(invoice_number);
CREATE INDEX IF NOT EXISTS idx_invoices_customer ON invoices(customer_name);
CREATE INDEX IF NOT EXISTS idx_invoices_issue_date ON invoices(issue_date DESC);

CREATE TABLE IF NOT EXISTS invoice_items (
  id TEXT PRIMARY KEY,
  invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  sort_order INTEGER NOT NULL,
  price_item_id TEXT REFERENCES price_items(id) ON DELETE SET NULL,
  item_name TEXT NOT NULL,
  quantity REAL NOT NULL CHECK (quantity > 0),
  unit TEXT NOT NULL DEFAULT '',
  unit_price INTEGER NOT NULL CHECK (unit_price >= 0),
  amount INTEGER NOT NULL CHECK (amount >= 0),
  is_custom INTEGER NOT NULL DEFAULT 0 CHECK (is_custom IN (0, 1))
);

CREATE INDEX IF NOT EXISTS idx_invoice_items_invoice ON invoice_items(invoice_id, sort_order);

CREATE TABLE IF NOT EXISTS deposits (
  id TEXT PRIMARY KEY,
  deposit_date TEXT NOT NULL,
  client_name TEXT NOT NULL,
  invoice_id TEXT REFERENCES invoices(id) ON DELETE SET NULL,
  invoice_number_text TEXT NOT NULL DEFAULT 'N/A',
  total_cost INTEGER NOT NULL CHECK (total_cost >= 0),
  amount_paid INTEGER NOT NULL DEFAULT 0 CHECK (amount_paid >= 0),
  balance_amount INTEGER NOT NULL CHECK (balance_amount >= 0),
  delivery_status TEXT NOT NULL DEFAULT 'Not Delivered' CHECK (delivery_status IN ('Delivered', 'Not Delivered')),
  notes TEXT NOT NULL DEFAULT '',
  created_by_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_deposits_date ON deposits(deposit_date DESC);
CREATE INDEX IF NOT EXISTS idx_deposits_invoice_id ON deposits(invoice_id);
CREATE INDEX IF NOT EXISTS idx_deposits_status ON deposits(delivery_status);
