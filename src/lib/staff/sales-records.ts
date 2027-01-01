// Server-side D1 helpers for sales records. Pure validation/normalization lives in
// ./sales (no relative imports there, so unit tests can load it directly).
export {
  SALES_EDITABLE_FIELDS,
  SalesInputError,
  diffSale,
  normalizeSaleInput,
  withPaymentState,
  type NormalizedSale,
  type SalesRecordOut,
  type SalesRecordRow,
} from './sales'

export async function resolveInvoiceLink(
  db: D1Database,
  invoiceId: string | null,
  piNumber: string | null
): Promise<string | null> {
  if (invoiceId) {
    const row = await db.prepare('SELECT id FROM invoices WHERE id = ? LIMIT 1').bind(invoiceId).first<{ id: string }>()
    return row?.id ?? null
  }
  if (piNumber && /^\d+$/.test(piNumber)) {
    const row = await db
      .prepare('SELECT id FROM invoices WHERE invoice_number = ? ORDER BY created_at DESC LIMIT 1')
      .bind(Number(piNumber))
      .first<{ id: string }>()
    return row?.id ?? null
  }
  return null
}

export function auditStatement(
  db: D1Database,
  saleId: string,
  action: 'created' | 'updated' | 'voided' | 'restored' | 'imported',
  actor: string,
  changes: unknown
): D1PreparedStatement {
  return db
    .prepare(
      'INSERT INTO sales_audit_log (id, sale_id, action, actor_username, changes_json) VALUES (?, ?, ?, ?, ?)'
    )
    .bind(crypto.randomUUID(), saleId, action, actor, changes === undefined ? null : JSON.stringify(changes))
}

export {
  SalesRuleError,
  buildPiLineKey,
  duplicateDepositError,
  duplicateSaleError,
  findBatchDuplicate,
  findMatchingPendingDeposit,
  formatLineItemLabel,
  hasActiveDepositDuplicate,
  hasActiveSaleDuplicate,
  normalizeLineItemKey,
  normalizePiKey,
  normalizeSupplied,
  normalizeValidSource,
  validateSuppliedAndSource,
  type PiLineCandidate,
  type SalesRuleErrorCode,
  type SuppliedFlag,
  type ValidSaleSource,
} from './sales-supplied-dedupe'
