import { NextRequest } from 'next/server'
import { requireStaffAuth, staffJson } from '@/lib/staff/auth'
import { todayIsoDate } from '@/lib/staff/constants'
import type { DepositRow } from '@/lib/staff/db'
import {
  SALES_LISTS,
  SALES_PRICES,
  isSalesCategory,
  type SalesCategory,
} from '@/lib/staff/sales'
import {
  SalesInputError,
  SalesRuleError,
  auditStatement,
  duplicateDepositError,
  duplicateSaleError,
  findBatchDuplicate,
  findMatchingPendingDeposit,
  hasActiveDepositDuplicate,
  hasActiveSaleDuplicate,
  normalizeSaleInput,
  resolveInvoiceLink,
  validateSuppliedAndSource,
  withPaymentState,
  type PiLineCandidate,
  type SalesRecordRow,
} from '@/lib/staff/sales-records'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const auth = await requireStaffAuth()
  if (auth.errorResponse) return auth.errorResponse

  const sp = req.nextUrl.searchParams
  const category = (sp.get('category') || '').trim().toLowerCase()
  const q = (sp.get('q') || '').trim()
  const status = (sp.get('status') || '').trim()
  const soldBy = (sp.get('soldBy') || '').trim()
  const dateFrom = (sp.get('dateFrom') || '').trim()
  const dateTo = (sp.get('dateTo') || '').trim()
  const includeVoided = sp.get('includeVoided') === '1'

  const conditions: string[] = []
  const bindings: (string | number)[] = []

  if (category && category !== 'all') {
    if (!isSalesCategory(category)) {
      return staffJson({ error: 'Unknown sales category' }, 400)
    }
    conditions.push('category = ?')
    bindings.push(category)
  }
  if (!includeVoided) {
    conditions.push('is_voided = 0')
  }
  if (q) {
    const pat = '%' + q + '%'
    conditions.push(
      '(customer_name LIKE ? OR customer_phone LIKE ? OR pi_number LIKE ? OR product_or_item LIKE ? OR colour LIKE ? OR grade LIKE ? OR supplier LIKE ? OR note LIKE ? OR sold_by LIKE ?)'
    )
    bindings.push(pat, pat, pat, pat, pat, pat, pat, pat, pat)
  }
  if (status) {
    if (status === 'Unpaid') {
      conditions.push('(amount IS NOT NULL AND amount > 0 AND amount_paid <= 0)')
    } else if (status === 'Part Paid') {
      conditions.push('(amount IS NOT NULL AND amount > 0 AND amount_paid > 0 AND amount_paid < amount)')
    } else if (status === 'Paid') {
      conditions.push('(amount IS NOT NULL AND amount > 0 AND amount_paid >= amount)')
    } else {
      conditions.push('LOWER(status) = LOWER(?)')
      bindings.push(status)
    }
  }
  if (soldBy) {
    conditions.push('LOWER(sold_by) = LOWER(?)')
    bindings.push(soldBy)
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateFrom)) {
    conditions.push('sale_date >= ?')
    bindings.push(dateFrom)
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateTo)) {
    conditions.push('sale_date <= ?')
    bindings.push(dateTo)
  }

  const where = conditions.length ? 'WHERE ' + conditions.join(' AND ') : ''
  const { results } = await auth.db
    .prepare(
      `SELECT * FROM sales_records ${where}
       ORDER BY sale_date DESC, created_at DESC, import_source ASC
       LIMIT 5000`
    )
    .bind(...bindings)
    .all<SalesRecordRow>()

  const sales = results.map(withPaymentState)

  // Summary over non-voided rows in the current filter
  const summary = {
    count: 0,
    totalAmount: 0,
    totalPaid: 0,
    totalBalance: 0,
    outstanding: 0,
    byPaymentState: { Paid: 0, 'Part Paid': 0, Unpaid: 0 } as Record<string, number>,
    byCategory: {} as Record<SalesCategory, { count: number; amount: number; paid: number; balance: number }>,
    voidedCount: 0,
  }
  for (const s of sales) {
    if (s.is_voided) {
      summary.voidedCount++
      continue
    }
    summary.count++
    summary.totalAmount += s.amount ?? 0
    summary.totalPaid += s.amount_paid ?? 0
    summary.totalBalance += s.balance ?? 0
    if ((s.balance ?? 0) < 0) summary.outstanding += -(s.balance ?? 0)
    summary.byPaymentState[s.payment_state] = (summary.byPaymentState[s.payment_state] ?? 0) + 1
    const c = (summary.byCategory[s.category] ??= { count: 0, amount: 0, paid: 0, balance: 0 })
    c.count++
    c.amount += s.amount ?? 0
    c.paid += s.amount_paid ?? 0
    c.balance += s.balance ?? 0
  }
  const r2 = (n: number) => Math.round(n * 100) / 100
  summary.totalAmount = r2(summary.totalAmount)
  summary.totalPaid = r2(summary.totalPaid)
  summary.totalBalance = r2(summary.totalBalance)
  summary.outstanding = r2(summary.outstanding)

  return staffJson({
    sales,
    summary,
    lists: SALES_LISTS,
    prices: SALES_PRICES,
    user: { username: auth.user.username, displayName: auth.user.displayName, role: auth.user.role },
  })
}

const INSERT_SALE_SQL = `INSERT INTO sales_records (
  id, category, sale_date, pi_number, invoice_id, customer_name, customer_phone, supplier,
  product_or_item, colour, grade, source, supplied, qty, list_price, discount, unit_price, amount,
  amount_paid, balance, paid_by, status, sold_by, note,
  created_by_user_id, created_by_username, updated_by_user_id, updated_by_username
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`

const INSERT_DEPOSIT_SQL = `INSERT INTO deposits (
  id, deposit_date, client_name, invoice_id, invoice_number_text,
  total_cost, amount_paid, balance_amount, delivery_status, notes,
  created_by_user_id, source, sale_category, product_or_item, colour, grade,
  qty, unit_price, customer_phone, sold_by, supply_status
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Not Delivered', ?, ?, 'sale_pending_supply', ?, ?, ?, ?, ?, ?, ?, ?, 'Pending')`

export async function POST(req: NextRequest) {
  const auth = await requireStaffAuth()
  if (auth.errorResponse) return auth.errorResponse

  try {
    const body = (await req.json()) as Record<string, unknown>
    const rawRows: Record<string, unknown>[] = Array.isArray(body.sales)
      ? (body.sales as Record<string, unknown>[])
      : [body]
    if (rawRows.length === 0) return staffJson({ error: 'Add at least one sale line' }, 400)
    if (rawRows.length > 100) return staffJson({ error: 'Too many sale lines in one request (max 100)' }, 400)

    const today = todayIsoDate()
    const topFromDepositId = typeof body.fromDepositId === 'string' && body.fromDepositId.trim() ? body.fromDepositId.trim() : null

    const parsed: Array<{
      n: ReturnType<typeof normalizeSaleInput>
      supplied: 'Yes' | 'No'
      source: 'From store' | 'Bought in' | null
      fromDepositId: string | null
    }> = []

    for (let i = 0; i < rawRows.length; i++) {
      const raw = { ...rawRows[i] }
      if (!raw.category && body.category) raw.category = body.category

      let supplyCheck: { supplied: 'Yes' | 'No'; source: 'From store' | 'Bought in' | null }
      try {
        supplyCheck = validateSuppliedAndSource(raw.supplied, raw.source)
      } catch (err) {
        if (err instanceof SalesRuleError) {
          const msg = rawRows.length > 1 ? `Line #${i + 1}: ${err.message}` : err.message
          return staffJson({ error: msg, code: err.code }, err.status)
        }
        return staffJson({ error: `Line #${i + 1}: Invalid supply information` }, 400)
      }

      let n
      try {
        n = normalizeSaleInput(raw, null, { today, soldBy: auth.user.displayName })
      } catch (err) {
        const msg = err instanceof SalesInputError ? err.message : 'Invalid sale line'
        return staffJson({ error: rawRows.length > 1 ? `Line #${i + 1}: ${msg}` : msg }, 400)
      }
      n.supplied = supplyCheck.supplied
      n.source = supplyCheck.source

      const rowFromDep =
        typeof raw.from_deposit_id === 'string' && raw.from_deposit_id.trim()
          ? raw.from_deposit_id.trim()
          : typeof raw.fromDepositId === 'string' && raw.fromDepositId.trim()
            ? raw.fromDepositId.trim()
            : topFromDepositId

      parsed.push({ n, supplied: supplyCheck.supplied, source: supplyCheck.source, fromDepositId: rowFromDep })
    }

    // 1. Check duplicates within the submitted batch
    const batchDup = findBatchDuplicate(
      parsed.map((p) => ({
        pi_number: p.n.pi_number,
        product_or_item: p.n.product_or_item,
        colour: p.n.colour,
        grade: p.n.grade,
        supplied: p.supplied,
      }))
    )
    if (batchDup) {
      const msg =
        rawRows.length > 1
          ? `Line #${batchDup.index + 1}: ${batchDup.error.message}`
          : batchDup.error.message
      return staffJson({ error: msg, code: batchDup.error.code }, batchDup.error.status)
    }

    // 2. Load existing active sales and non-receipt deposits for deduplication and deposit wiring
    const [existingSalesRes, existingDepositsRes] = await Promise.all([
      auth.db
        .prepare(
          `SELECT id, pi_number, product_or_item, colour, grade, is_voided
           FROM sales_records
           WHERE is_voided = 0 AND pi_number IS NOT NULL AND TRIM(pi_number) <> ''`
        )
        .all<PiLineCandidate>(),
      auth.db
        .prepare(
          `SELECT id, invoice_number_text, product_or_item, colour, grade, source, supply_status
           FROM deposits
           WHERE COALESCE(source, 'manual') <> 'receipt'`
        )
        .all<PiLineCandidate & { id: string }>(),
    ])

    const existingSales = existingSalesRes.results ?? []
    const existingDeposits = existingDepositsRes.results ?? []
    const matchedDepositIds = new Set<string>()

    const statements: D1PreparedStatement[] = []
    const saleIds: string[] = []
    const depositIds: string[] = []
    const linkedDepositIds: string[] = []

    for (let i = 0; i < parsed.length; i++) {
      const { n, supplied, source, fromDepositId } = parsed[i]
      const invoiceId = await resolveInvoiceLink(auth.db, n.invoice_id, n.pi_number)

      if (supplied === 'Yes') {
        // Block duplicate active sale for same PI + line item
        if (hasActiveSaleDuplicate(n, existingSales)) {
          const err = duplicateSaleError(n.pi_number, n.product_or_item, n.colour, n.grade)
          const msg = rawRows.length > 1 ? `Line #${i + 1}: ${err.message}` : err.message
          return staffJson({ error: msg, code: err.code }, err.status)
        }

        const id = crypto.randomUUID()
        saleIds.push(id)
        statements.push(
          auth.db
            .prepare(INSERT_SALE_SQL)
            .bind(
              id,
              n.category,
              n.sale_date,
              n.pi_number,
              invoiceId,
              n.customer_name,
              n.customer_phone,
              n.supplier,
              n.product_or_item,
              n.colour,
              n.grade,
              source,
              'Yes',
              n.qty,
              n.list_price,
              n.discount,
              n.unit_price,
              n.amount,
              n.amount_paid,
              n.balance,
              n.paid_by,
              n.status,
              n.sold_by,
              n.note,
              auth.user.id,
              auth.user.username,
              auth.user.id,
              auth.user.username
            )
        )
        statements.push(
          auditStatement(auth.db, id, 'created', auth.user.username, {
            ...n,
            invoice_id: invoiceId,
            ...(rawRows.length > 1 ? { batch: true } : {}),
          })
        )

        // Wire to Deposits: if a pending deposit matches this PI + line item (or fromDepositId), mark it Supplied
        const remainingDeposits = existingDeposits.filter((d) => !matchedDepositIds.has(d.id))
        const pendingDep = findMatchingPendingDeposit(n, remainingDeposits, fromDepositId)
        if (pendingDep) {
          matchedDepositIds.add(pendingDep.id)
          linkedDepositIds.push(pendingDep.id)
          statements.push(
            auth.db
              .prepare(
                `UPDATE deposits
                 SET supply_status = 'Supplied', delivery_status = 'Delivered', linked_sale_id = ?, updated_at = datetime('now')
                 WHERE id = ?`
              )
              .bind(id, pendingDep.id)
          )
        }
      } else {
        // supplied === 'No' -> log to Deposits ONLY (never insert into sales_records, never deduct stock)
        if (hasActiveSaleDuplicate(n, existingSales)) {
          const err = duplicateSaleError(n.pi_number, n.product_or_item, n.colour, n.grade)
          const msg = rawRows.length > 1 ? `Line #${i + 1}: ${err.message}` : err.message
          return staffJson({ error: msg, code: err.code }, err.status)
        }
        if (hasActiveDepositDuplicate(n, existingDeposits)) {
          const err = duplicateDepositError(n.pi_number, n.product_or_item, n.colour, n.grade)
          const msg = rawRows.length > 1 ? `Line #${i + 1}: ${err.message}` : err.message
          return staffJson({ error: msg, code: err.code }, err.status)
        }

        const depId = crypto.randomUUID()
        depositIds.push(depId)
        const totalCost = Math.max(0, Math.round(n.amount ?? 0))
        const amountPaid = Math.max(0, Math.round(n.amount_paid ?? 0))
        const balanceAmount = Math.max(0, totalCost - amountPaid)
        const clientName = n.customer_name || 'Walk-in / Unspecified'
        const invoiceNumberText = n.pi_number || 'N/A'

        statements.push(
          auth.db
            .prepare(INSERT_DEPOSIT_SQL)
            .bind(
              depId,
              n.sale_date || today,
              clientName,
              invoiceId,
              invoiceNumberText,
              totalCost,
              amountPaid,
              balanceAmount,
              n.note || '',
              auth.user.id,
              n.category,
              n.product_or_item,
              n.colour,
              n.grade,
              n.qty,
              n.unit_price,
              n.customer_phone,
              n.sold_by
            )
        )
      }
    }

    await auth.db.batch(statements)

    let insertedSales: SalesRecordRow[] = []
    if (saleIds.length > 0) {
      const ph = saleIds.map(() => '?').join(', ')
      const { results } = await auth.db
        .prepare(`SELECT * FROM sales_records WHERE id IN (${ph})`)
        .bind(...saleIds)
        .all<SalesRecordRow>()
      insertedSales = results
    }

    let insertedDeposits: DepositRow[] = []
    if (depositIds.length > 0) {
      const ph = depositIds.map(() => '?').join(', ')
      const { results } = await auth.db
        .prepare(`SELECT * FROM deposits WHERE id IN (${ph})`)
        .bind(...depositIds)
        .all<DepositRow>()
      insertedDeposits = results
    }

    return staffJson(
      {
        sales: insertedSales.map(withPaymentState),
        deposits: insertedDeposits,
        linkedDepositIds,
      },
      201
    )
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to record sale'
    return staffJson({ error: message }, 400)
  }
}
