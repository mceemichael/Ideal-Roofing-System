-- 0013_sales_supplied_and_dedupe.sql
-- Adds Supplied tracking on sales_records, line-item & supply-status fields on deposits
-- (so unsupplied sales log to Deposits only and stay wired to Sales), and lookup indexes
-- for per-PI + line-item deduplication across Sales and Deposits.

-- 1. Track whether a sale line was actually supplied ('Yes' or 'No').
--    Existing historical rows are backfilled to 'Yes' so stock calculations remain unchanged.
ALTER TABLE sales_records ADD COLUMN supplied TEXT DEFAULT 'Yes';
UPDATE sales_records SET supplied = 'Yes' WHERE supplied IS NULL;

-- 2. Preserve line-item details and supply linkage on deposits when an unsupplied sale
--    line is logged to Deposits only (source = 'sale_pending_supply').
ALTER TABLE deposits ADD COLUMN sale_category TEXT;
ALTER TABLE deposits ADD COLUMN product_or_item TEXT;
ALTER TABLE deposits ADD COLUMN colour TEXT;
ALTER TABLE deposits ADD COLUMN grade TEXT;
ALTER TABLE deposits ADD COLUMN qty REAL;
ALTER TABLE deposits ADD COLUMN unit_price REAL;
ALTER TABLE deposits ADD COLUMN customer_phone TEXT;
ALTER TABLE deposits ADD COLUMN sold_by TEXT;
ALTER TABLE deposits ADD COLUMN supply_status TEXT NOT NULL DEFAULT 'Pending';
ALTER TABLE deposits ADD COLUMN linked_sale_id TEXT REFERENCES sales_records(id) ON DELETE SET NULL;

-- 3. Non-unique lookup indexes for fast PI + line-item deduplication and supply reconciliation.
--    (Legacy Excel-imported rows in sales_records contain historical duplicates, so strict
--     deduplication is enforced at the API and UI layers without breaking existing data.)
CREATE INDEX IF NOT EXISTS idx_sales_records_pi_active ON sales_records(pi_number, is_voided);
CREATE INDEX IF NOT EXISTS idx_deposits_pi_item ON deposits(invoice_number_text, product_or_item);
CREATE INDEX IF NOT EXISTS idx_deposits_supply_status ON deposits(supply_status);
