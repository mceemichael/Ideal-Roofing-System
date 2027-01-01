-- QR-code invoice authenticity verification: each invoice gets an unguessable
-- 32-char lowercase hex token used in https://idealroofingsystem.com/verify/<token>/.
-- Existing invoices are backfilled separately with cryptographically random tokens.
ALTER TABLE invoices ADD COLUMN verify_token TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_invoices_verify_token ON invoices(verify_token);
