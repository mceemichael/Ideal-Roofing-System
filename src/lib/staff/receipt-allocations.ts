// Multi-PI allocation helpers for E-Receipts (Ideal Roofing System staff portal).
// One combined client payment can settle two or more separate Proforma Invoices.
// Pure functions with ZERO imports so unit tests can load this file directly.

export class AllocationInputError extends Error {}

export interface AllocationInput {
  invoiceId: string
  amountApplied: number
}

export interface ReceiptAllocationRow {
  id: string
  receipt_id: string
  invoice_id: string
  pi_number: string
  category_name: string
  pi_total: number
  previously_paid: number
  amount_applied: number
  balance_after: number
  sort_order: number
  created_at: string
}

export const MAX_ALLOCATIONS = 10
export const SPLIT_TOLERANCE = 0.01

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100
}

function money(v: unknown): number {
  if (v === null || v === undefined || v === '') return NaN
  const n = Number(typeof v === 'string' ? v.replace(/[₦,\s]/g, '') : v)
  return Number.isFinite(n) ? round2(n) : NaN
}

/**
 * Reads the optional `allocations` array from a receipt payload.
 * Returns null when absent / empty. Throws AllocationInputError for malformed input.
 * A single allocation is treated as a normal single-PI receipt by the caller.
 */
export function parseAllocationsInput(raw: unknown): AllocationInput[] | null {
  if (raw === null || raw === undefined || raw === '') return null
  if (!Array.isArray(raw)) throw new AllocationInputError('Allocations must be a list of PIs')
  if (raw.length === 0) return null
  if (raw.length > MAX_ALLOCATIONS) throw new AllocationInputError('A receipt can cover at most ' + MAX_ALLOCATIONS + ' PIs')
  const out: AllocationInput[] = []
  for (const it of raw) {
    if (!it || typeof it !== 'object') throw new AllocationInputError('Each allocation must name a PI and an amount')
    const o = it as Record<string, unknown>
    const invoiceId = String(o.invoiceId ?? o.invoice_id ?? '').trim()
    if (!invoiceId) throw new AllocationInputError('Each allocation must name a PI')
    const amountApplied = money(o.amountApplied ?? o.amount_applied)
    out.push({ invoiceId: invoiceId.slice(0, 64), amountApplied })
  }
  return out
}

/** Validates a multi-PI split (2+ PIs): no duplicates, every amount > 0, split adds up to the amount paid. */
export function validateMultiAllocations(allocs: AllocationInput[], amountPaidNow: number): void {
  if (allocs.length < 2) throw new AllocationInputError('Attach at least two PIs for a combined receipt')
  const seen = new Set<string>()
  for (const a of allocs) {
    if (seen.has(a.invoiceId)) throw new AllocationInputError('The same PI is attached more than once')
    seen.add(a.invoiceId)
    if (!Number.isFinite(a.amountApplied) || a.amountApplied <= 0) {
      throw new AllocationInputError('Each attached PI needs an amount applied greater than zero')
    }
  }
  const sum = round2(allocs.reduce((s, a) => s + a.amountApplied, 0))
  if (Math.abs(sum - round2(amountPaidNow)) > SPLIT_TOLERANCE + 1e-9) {
    throw new AllocationInputError(
      'The amounts applied to the attached PIs (' + sum.toLocaleString('en-NG') + ') must add up to the amount paid on this receipt (' +
        round2(amountPaidNow).toLocaleString('en-NG') + ')'
    )
  }
}

/**
 * Auto-split: distributes amountPaidNow across the attached PIs in order, each up to its
 * remaining balance. Anything left over after every PI is fully settled goes to the last PI.
 */
export function autoSplitAllocations(amountPaidNow: number, remainingBalances: number[]): number[] {
  let left = round2(Math.max(0, Number(amountPaidNow) || 0))
  const out = remainingBalances.map((rem) => {
    const cap = Math.max(0, round2(Number(rem) || 0))
    const take = round2(Math.min(cap, left))
    left = round2(left - take)
    return take
  })
  if (left > 0 && out.length) out[out.length - 1] = round2(out[out.length - 1] + left)
  return out
}

/** How much of the payment is not yet assigned (positive = left to allocate, negative = over-allocated). */
export function unallocatedAmount(amountPaidNow: number, applied: number[]): number {
  return round2(round2(Number(amountPaidNow) || 0) - round2(applied.reduce((s, a) => s + (Number(a) || 0), 0)))
}

/** "38003, 67933" */
export function combinedPiNumbers(pis: string[]): string {
  return pis.map((p) => String(p).trim()).filter(Boolean).join(', ')
}

/** "#38003, #67933" */
export function displayPiNumbers(piNumber: string | null | undefined): string {
  const parts = String(piNumber ?? '')
    .split(',')
    .map((p) => p.trim().replace(/^#/, ''))
    .filter(Boolean)
  return parts.map((p) => '#' + p).join(', ')
}

// ---------------------------------------------------------------- database helpers

/** Allocations of one receipt, in the order they were attached. */
export async function loadReceiptAllocations(db: D1Database, receiptId: string): Promise<ReceiptAllocationRow[]> {
  const res = await db
    .prepare('SELECT * FROM receipt_allocations WHERE receipt_id = ? ORDER BY sort_order ASC')
    .bind(receiptId)
    .all<ReceiptAllocationRow>()
  return res.results ?? []
}

/** Allocations for many receipts, grouped by receipt id (for list responses). */
export async function loadAllocationsForReceipts(
  db: D1Database,
  receiptIds: string[]
): Promise<Map<string, ReceiptAllocationRow[]>> {
  const map = new Map<string, ReceiptAllocationRow[]>()
  if (!receiptIds.length) return map
  const res = await db
    .prepare('SELECT * FROM receipt_allocations ORDER BY receipt_id, sort_order ASC')
    .all<ReceiptAllocationRow>()
  const wanted = new Set(receiptIds)
  for (const a of res.results ?? []) {
    if (!wanted.has(a.receipt_id)) continue
    const list = map.get(a.receipt_id) ?? []
    list.push(a)
    map.set(a.receipt_id, list)
  }
  return map
}

export interface InvoicePaidSummary {
  /** Counted deposits on the PI (manual deposits + deposits mirrored from non-voided receipts). */
  depositsPaid: number
  /** Amounts applied to this PI by non-voided multi-PI receipts that were NOT mirrored as a deposit. */
  unmirroredAllocated: number
  total: number
}

/**
 * How much has already been paid toward a PI, without double counting:
 * counted deposits, plus allocations from non-voided multi-PI receipts that have no mirrored
 * deposit row on this PI.
 */
export async function invoicePaidSummary(db: D1Database, invoiceId: string): Promise<InvoicePaidSummary> {
  const dep = await db
    .prepare(
      `SELECT COALESCE(SUM(d2.amount_paid), 0) AS paid FROM deposits d2
       WHERE d2.invoice_id = ?1
         AND (d2.receipt_id IS NULL OR EXISTS (SELECT 1 FROM receipts rx WHERE rx.id = d2.receipt_id AND rx.is_voided = 0))`
    )
    .bind(invoiceId)
    .first<{ paid: number }>()
  const alloc = await db
    .prepare(
      `SELECT COALESCE(SUM(a.amount_applied), 0) AS paid
       FROM receipt_allocations a
       JOIN receipts r ON r.id = a.receipt_id
       WHERE a.invoice_id = ?1 AND r.is_voided = 0
         AND NOT EXISTS (SELECT 1 FROM deposits d WHERE d.receipt_id = a.receipt_id AND d.invoice_id = a.invoice_id)`
    )
    .bind(invoiceId)
    .first<{ paid: number }>()
  const depositsPaid = round2(Number(dep?.paid) || 0)
  const unmirroredAllocated = round2(Number(alloc?.paid) || 0)
  return { depositsPaid, unmirroredAllocated, total: round2(depositsPaid + unmirroredAllocated) }
}

export interface PreviousReceiptForInvoice {
  id: string
  receipt_number: string
  receipt_date: string
  amount_paid_now: number
  total_paid_to_date: number
  allocated: number
}

/**
 * Non-voided multi-PI receipts that applied money to this invoice.
 * amount_paid_now / allocated = the amount applied to THIS PI (not the whole combined payment).
 */
export async function allocatedReceiptsForInvoice(db: D1Database, invoiceId: string): Promise<PreviousReceiptForInvoice[]> {
  const res = await db
    .prepare(
      `SELECT r.id, r.receipt_number, r.receipt_date, a.amount_applied, r.total_paid_to_date
       FROM receipt_allocations a
       JOIN receipts r ON r.id = a.receipt_id
       WHERE a.invoice_id = ? AND r.is_voided = 0
       ORDER BY CAST(r.receipt_number AS INTEGER) ASC`
    )
    .bind(invoiceId)
    .all<{ id: string; receipt_number: string; receipt_date: string; amount_applied: number; total_paid_to_date: number }>()
  return (res.results ?? []).map((x) => ({
    id: x.id,
    receipt_number: x.receipt_number,
    receipt_date: x.receipt_date,
    amount_paid_now: round2(Number(x.amount_applied) || 0),
    total_paid_to_date: x.total_paid_to_date,
    allocated: round2(Number(x.amount_applied) || 0),
  }))
}
