-- 0011_staff_stock_in_bookkeeping.sql
-- Staff portal fixes (23 Dec 2026):
--   * Separate staff stock-in BOOKKEEPING log for Folake / Jennifer. It never touches the
--     Admin Stock Book (stone_/gutter_/aluzinc_ inventory, stock-in tables, stock_audit_log).
--   * Receipt -> deposit link: deposits.receipt_id / deposits.source so a receipt recorded
--     against a PI shows up as a deposit on that PI (one deposit row per receipt).
--   * Stone-coated (Gerard) price list: add every stone-coated stock item missing from the list,
--     priced at the stock book's selling price (selling prices only, no cost prices).
--   * Roof paint: add the 4L tin (₦40,000, from idealroofingsystem.com/ideal-roof-paint-price-list/).

CREATE TABLE IF NOT EXISTS staff_stock_in_bookkeeping (
  id TEXT PRIMARY KEY,
  entry_date TEXT NOT NULL,                 -- ISO YYYY-MM-DD
  category TEXT NOT NULL CHECK (category IN ('Stone-Coated', 'Gutter', 'Alu Zinc', 'Aluminium', 'Roof Paint', 'Other')),
  item_name TEXT NOT NULL,
  colour TEXT,
  gauge_or_size TEXT,
  quantity REAL NOT NULL CHECK (quantity > 0),
  unit TEXT,
  supplier TEXT,
  notes TEXT,
  is_voided INTEGER NOT NULL DEFAULT 0 CHECK (is_voided IN (0, 1)),
  void_reason TEXT,
  voided_by_username TEXT,
  voided_at TEXT,
  created_by_user_id TEXT,
  created_by_username TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_staff_stock_in_bk_date ON staff_stock_in_bookkeeping(entry_date DESC);
CREATE INDEX IF NOT EXISTS idx_staff_stock_in_bk_cat ON staff_stock_in_bookkeeping(category);

-- Receipt -> deposit link
ALTER TABLE deposits ADD COLUMN receipt_id TEXT REFERENCES receipts(id) ON DELETE SET NULL;
ALTER TABLE deposits ADD COLUMN source TEXT NOT NULL DEFAULT 'manual';
CREATE UNIQUE INDEX IF NOT EXISTS idx_deposits_receipt_id ON deposits(receipt_id) WHERE receipt_id IS NOT NULL;

-- Backfill: existing non-voided receipts linked to a PI become deposits (one deposit row per receipt,
-- amount = the amount paid on that receipt). Skipped when the receipt was issued FROM a deposit, when a
-- deposit already points at the receipt, or when a manual deposit already exists for the same PI with the
-- same amount (no double counting).
INSERT INTO deposits (
  id, deposit_date, client_name, invoice_id, invoice_number_text, total_cost, amount_paid, balance_amount,
  delivery_status, notes, created_by_user_id, receipt_id, source
)
SELECT
  'rcpt-dep-' || r.id,
  r.receipt_date,
  COALESCE(i.customer_name, r.customer_name),
  i.id,
  CAST(i.invoice_number AS TEXT),
  i.total_cost,
  CAST(ROUND(r.amount_paid_now) AS INTEGER),
  0,
  'Not Delivered',
  'From e-receipt #' || r.receipt_number || ' (' || r.payment_status || ', ' || r.payment_method || ')'
    || CASE WHEN r.payment_reference IS NOT NULL AND r.payment_reference <> '' THEN ' - ' || r.payment_reference ELSE '' END,
  COALESCE(r.created_by_user_id, (SELECT id FROM users WHERE username = 'admin' LIMIT 1)),
  r.id,
  'receipt'
FROM receipts r
JOIN invoices i ON i.id = r.invoice_id
WHERE r.is_voided = 0
  AND r.deposit_id IS NULL
  AND r.amount_paid_now > 0
  AND NOT EXISTS (SELECT 1 FROM deposits d WHERE d.receipt_id = r.id)
  AND NOT EXISTS (
    SELECT 1 FROM deposits d
    WHERE d.receipt_id IS NULL AND d.invoice_id = i.id
      AND d.amount_paid = CAST(ROUND(r.amount_paid_now) AS INTEGER)
  );

-- Balance on each deposit row of a PI = PI total - all counted deposits recorded for that PI
-- (manual deposits + deposits from receipts that are not voided).
UPDATE deposits
SET balance_amount = MAX(0, total_cost - COALESCE((
  SELECT SUM(d2.amount_paid) FROM deposits d2
  WHERE d2.invoice_id = deposits.invoice_id
    AND (d2.receipt_id IS NULL OR EXISTS (SELECT 1 FROM receipts rx WHERE rx.id = d2.receipt_id AND rx.is_voided = 0))
), 0)),
updated_at = datetime('now')
WHERE invoice_id IS NOT NULL
  AND invoice_id IN (SELECT invoice_id FROM deposits WHERE source = 'receipt');

-- Stone-coated (Gerard) items from the stock book that were missing from the price list.
-- unit_price = stock book selling price. ST-18 (Flatsheet Black, grade "Gerard") was merged into ST-25 and is skipped. Romania is included although it is out of stock today.
INSERT OR IGNORE INTO price_items (id, category_key, name, unit, unit_price, active, sort_order) VALUES
  ('sc-st-roman-055-black',        'stone-coated', 'Roman 0.55mm - Black',                    'sqm', 5400, 1, 1),
  ('sc-st-shingle-055-wine-patch', 'stone-coated', 'Shingle 0.55mm - Wine with Black Patch',  'sqm', 5200, 1, 2),
  ('sc-st-milano-055-wine-patch',  'stone-coated', 'Milano 0.55mm - Wine with Black Patch',   'sqm', 5200, 1, 3),
  ('sc-st-shingle-055-black',      'stone-coated', 'Shingle 0.55mm - Black',                  'sqm', 5200, 1, 4),
  ('sc-st-romania-055-black',      'stone-coated', 'Romania 0.55mm - Black',                  'sqm', 5800, 1, 4),
  ('sc-st-woodshake-055-black',    'stone-coated', 'Wood Shake 0.55mm - Black',               'sqm', 5400, 1, 5),
  ('sc-st-classic-055-black',      'stone-coated', 'Classic 0.55mm - Black',                  'sqm', 5200, 1, 6),
  ('sc-st-classic-065-black',      'stone-coated', 'Classic 0.65mm - Black',                  'sqm', 6500, 1, 7),
  ('sc-st-milano-050-black',       'stone-coated', 'Milano 0.50mm - Black',                   'sqm', 4800, 1, 8),
  ('sc-st-milano-055-black',       'stone-coated', 'Milano 0.55mm - Black',                   'sqm', 5200, 1, 9),
  ('sc-st-bond-055-black',         'stone-coated', 'Bond 0.55mm - Black',                     'sqm', 5200, 1, 11),
  ('sc-st-bond-055-coffee',        'stone-coated', 'Bond 0.55mm - Coffee Black',              'sqm', 5300, 1, 12),
  ('sc-st-milano-055-wine-dot',    'stone-coated', 'Milano 0.55mm - Wine with Black Dot',     'sqm', 5200, 1, 13),
  ('sc-st-milano-055-coffee',      'stone-coated', 'Milano 0.55mm - Coffee Black',            'sqm', 5200, 1, 14),
  ('sc-st-milano-055-wine',        'stone-coated', 'Milano 0.55mm - Wine',                    'sqm', 5200, 1, 15),
  ('sc-st-bond-055-wine',          'stone-coated', 'Bond 0.55mm - Wine',                      'sqm', 5200, 1, 16),
  ('sc-st-bond-050-black',         'stone-coated', 'Bond 0.50mm - Black',                     'sqm', 4600, 1, 17),
  ('sc-st-flatsheet-055-wine',     'stone-coated', 'Gerard Flatsheet 0.55mm - Wine with Black Patch', 'pcs', 4600, 1, 21),
  ('sc-st-flatsheet-055-coffee',   'stone-coated', 'Gerard Flatsheet 0.55mm - Coffee Black',  'pcs', 4600, 1, 22),
  ('sc-st-shingle-055-white',      'stone-coated', 'Shingle 0.55mm - White and Black',        'sqm', 5200, 1, 23),
  ('sc-st-flatsheet-050-black',    'stone-coated', 'Gerard Flatsheet 0.50mm - Black',         'pcs', 4300, 1, 24),
  ('sc-st-ridge-055-wine',         'stone-coated', 'Gerard Ridge 0.55mm - Wine with Black Patch', 'pcs', 2800, 1, 31);

-- Roof paint: 4L tin (confirmed on the live Ideal Roof Paint price list, December 2026: ₦40,000).
INSERT OR IGNORE INTO price_items (id, category_key, name, unit, unit_price, active, sort_order) VALUES
  ('rp-4l-paint', 'roof-paint', '4L Paint', 'tin', 40000, 1, 15);
