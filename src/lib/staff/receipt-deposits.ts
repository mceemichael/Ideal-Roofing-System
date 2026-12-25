import type { InvoiceRow } from './db'

/**
 * Receipt -> deposit sync.
 *
 * Every non-voided receipt linked to a PI is mirrored as ONE deposit row on that PI
 * (deposits.receipt_id = receipt id, deposits.source = 'receipt'). Voiding the receipt
 * removes its mirrored deposit again; restoring brings it back. Receipts that were
 * issued FROM a deposit (receipts.deposit_id set) are not mirrored, because that
 * payment is already in the deposit tracker.
 *
 * Multi-PI receipts (receipt_allocations rows): one mirrored deposit row PER allocated PI,
 * amount = the amount applied to that PI. Voiding removes every mirrored row of the receipt;
 * restoring recreates them. Balances are recalculated for every affected PI.
 *
 * The balance on every deposit row of a PI = PI total - all counted deposits on that PI
 * (manual deposits + deposits whose receipt is not voided).
 */

export interface ReceiptForDeposit {
  id: string
  receipt_number: string
  receipt_date: string
  invoice_id: string | null
  deposit_id: string | null
  customer_name: string
  amount_paid_now: number
  payment_status: string
  payment_method: string
  payment_reference: string | null
  is_voided: number
  created_by_user_id: string | null
}

export function receiptDepositNote(r: Pick<ReceiptForDeposit, 'receipt_number' | 'payment_status' | 'payment_method' | 'payment_reference'>): string {
  const ref = (r.payment_reference || '').trim()
  return (
    'From e-receipt #' + r.receipt_number + ' (' + r.payment_status + ', ' + r.payment_method + ')' + (ref ? ' - ' + ref : '')
  )
}

/** SQL condition: deposit rows that count toward a PI's paid total. */
export const COUNTED_DEPOSIT_SQL =
  "(COALESCE(d2.source, 'manual') <> 'sale_pending_supply' AND (d2.receipt_id IS NULL OR EXISTS (SELECT 1 FROM receipts rx WHERE rx.id = d2.receipt_id AND rx.is_voided = 0)))"

export async function recalcInvoiceDepositBalances(db: D1Database, invoiceId: string | null): Promise<void> {
  if (!invoiceId) return
  await db
    .prepare(
      `UPDATE deposits
       SET balance_amount = MAX(0, total_cost - COALESCE((
         SELECT SUM(d2.amount_paid) FROM deposits d2
         WHERE d2.invoice_id = deposits.invoice_id AND ${COUNTED_DEPOSIT_SQL}
       ), 0)),
       updated_at = datetime('now')
       WHERE invoice_id = ? AND COALESCE(source, 'manual') <> 'sale_pending_supply'`
    )
    .bind(invoiceId)
    .run()
}

export type ReceiptDepositSyncResult =
  | 'created'
  | 'exists'
  | 'removed'
  | 'skipped'
  | 'covered-by-manual-deposit'
  | 'multi-created'
  | 'multi-exists'
  | 'multi-removed'

interface AllocationForDeposit {
  invoice_id: string
  pi_number: string
  pi_total: number
  amount_applied: number
}

export function multiReceiptDepositNote(
  r: Pick<ReceiptForDeposit, 'receipt_number' | 'payment_method' | 'payment_reference'>,
  piNumbers: string[]
): string {
  const ref = (r.payment_reference || '').trim()
  return (
    'From e-receipt #' +
    r.receipt_number +
    ' (combined payment for PI #' +
    piNumbers.join(', #') +
    ', ' +
    r.payment_method +
    ')' +
    (ref ? ' - ' + ref : '')
  )
}

async function loadAllocations(db: D1Database, receiptId: string): Promise<AllocationForDeposit[]> {
  const res = await db
    .prepare(
      'SELECT invoice_id, pi_number, pi_total, amount_applied FROM receipt_allocations WHERE receipt_id = ? ORDER BY sort_order ASC'
    )
    .bind(receiptId)
    .all<AllocationForDeposit>()
  return res.results ?? []
}

async function recalcMany(db: D1Database, invoiceIds: Iterable<string | null>): Promise<void> {
  for (const id of new Set([...invoiceIds].filter((x): x is string => !!x))) {
    await recalcInvoiceDepositBalances(db, id)
  }
}

async function syncMultiPiReceipt(
  db: D1Database,
  r: ReceiptForDeposit,
  allocs: AllocationForDeposit[],
  actorUserId?: string | null
): Promise<ReceiptDepositSyncResult> {
  const mirrored = await db
    .prepare('SELECT id, invoice_id FROM deposits WHERE receipt_id = ?')
    .bind(r.id)
    .all<{ id: string; invoice_id: string | null }>()
  const mirroredRows = mirrored.results ?? []

  if (r.is_voided) {
    if (!mirroredRows.length) return 'skipped'
    await db.prepare('DELETE FROM deposits WHERE receipt_id = ?').bind(r.id).run()
    await recalcMany(db, [...allocs.map((a) => a.invoice_id), ...mirroredRows.map((m) => m.invoice_id)])
    return 'multi-removed'
  }

  const createdBy = r.created_by_user_id || actorUserId
  let inserted = 0
  if (createdBy) {
    const note = multiReceiptDepositNote(r, allocs.map((a) => a.pi_number))
    for (const a of allocs) {
      if (mirroredRows.some((m) => m.invoice_id === a.invoice_id)) continue
      const paid = Math.round(Number(a.amount_applied) || 0)
      if (paid <= 0) continue
      const inv = await db
        .prepare('SELECT id, customer_name, invoice_number, total_cost FROM invoices WHERE id = ? LIMIT 1')
        .bind(a.invoice_id)
        .first<Pick<InvoiceRow, 'id' | 'customer_name' | 'invoice_number' | 'total_cost'>>()
      await db
        .prepare(
          `INSERT OR IGNORE INTO deposits (
             id, deposit_date, client_name, invoice_id, invoice_number_text, total_cost, amount_paid, balance_amount,
             delivery_status, notes, created_by_user_id, receipt_id, source
           ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 'Not Delivered', ?, ?, ?, 'receipt')`
        )
        .bind(
          'rcpt-dep-' + r.id + '-' + a.invoice_id,
          r.receipt_date,
          inv?.customer_name || r.customer_name,
          a.invoice_id,
          inv ? String(inv.invoice_number) : a.pi_number,
          inv ? inv.total_cost : Math.round(Number(a.pi_total) || 0),
          paid,
          note,
          createdBy,
          r.id
        )
        .run()
      inserted++
    }
  }
  await recalcMany(db, [...allocs.map((a) => a.invoice_id), ...mirroredRows.map((m) => m.invoice_id)])
  return inserted > 0 ? 'multi-created' : 'multi-exists'
}

export async function syncDepositForReceipt(
  db: D1Database,
  receiptId: string,
  actorUserId?: string | null
): Promise<ReceiptDepositSyncResult> {
  const r = await db.prepare('SELECT * FROM receipts WHERE id = ? LIMIT 1').bind(receiptId).first<ReceiptForDeposit>()
  if (!r) return 'skipped'

  const allocs = await loadAllocations(db, r.id)
  if (allocs.length > 0) return syncMultiPiReceipt(db, r, allocs, actorUserId)

  if (!r.invoice_id) return 'skipped'

  const existing = await db
    .prepare('SELECT id, invoice_id FROM deposits WHERE receipt_id = ? LIMIT 1')
    .bind(r.id)
    .first<{ id: string; invoice_id: string | null }>()

  if (r.is_voided) {
    if (existing) {
      await db.prepare('DELETE FROM deposits WHERE id = ? AND receipt_id = ?').bind(existing.id, r.id).run()
      await recalcInvoiceDepositBalances(db, existing.invoice_id ?? r.invoice_id)
      return 'removed'
    }
    return 'skipped'
  }

  if (existing) {
    await recalcInvoiceDepositBalances(db, r.invoice_id)
    return 'exists'
  }
  if (r.deposit_id) return 'skipped'

  const paid = Math.round(Number(r.amount_paid_now) || 0)
  if (paid <= 0) return 'skipped'

  const inv = await db.prepare('SELECT * FROM invoices WHERE id = ? LIMIT 1').bind(r.invoice_id).first<InvoiceRow>()
  if (!inv) return 'skipped'

  // A manually logged deposit for the same PI and the same amount already records this payment.
  const manual = await db
    .prepare('SELECT id FROM deposits WHERE invoice_id = ? AND receipt_id IS NULL AND amount_paid = ? LIMIT 1')
    .bind(inv.id, paid)
    .first<{ id: string }>()
  if (manual) return 'covered-by-manual-deposit'

  const createdBy = r.created_by_user_id || actorUserId
  if (!createdBy) return 'skipped'

  await db
    .prepare(
      `INSERT OR IGNORE INTO deposits (
         id, deposit_date, client_name, invoice_id, invoice_number_text, total_cost, amount_paid, balance_amount,
         delivery_status, notes, created_by_user_id, receipt_id, source
       ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 'Not Delivered', ?, ?, ?, 'receipt')`
    )
    .bind(
      'rcpt-dep-' + r.id,
      r.receipt_date,
      inv.customer_name || r.customer_name,
      inv.id,
      String(inv.invoice_number),
      inv.total_cost,
      paid,
      receiptDepositNote(r),
      createdBy,
      r.id
    )
    .run()

  await recalcInvoiceDepositBalances(db, inv.id)
  return 'created'
}
