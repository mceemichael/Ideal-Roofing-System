-- Per-item negotiated rates: store the official master list price at the time
-- the invoice was issued, so haggled line rates (unit_price != list_unit_price)
-- can be flagged internally. NULL for custom lines and for invoices issued
-- before this migration.
ALTER TABLE invoice_items ADD COLUMN list_unit_price INTEGER;
