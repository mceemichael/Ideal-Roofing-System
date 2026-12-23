import { NextRequest } from 'next/server'
import { requireStaffAuth, staffJson } from '@/lib/staff/auth'
import { todayIsoDate } from '@/lib/staff/constants'
import {
  SALES_LISTS,
  SALES_PRICES,
  isSalesCategory,
  type SalesCategory,
} from '@/lib/staff/sales'
import {
  SalesInputError,
  auditStatement,
  normalizeSaleInput,
  resolveInvoiceLink,
  withPaymentState,
  type SalesRecordRow,
} from '@/lib/staff/sales-records'

export const dynamic = 'force-dynamic'

const PAYMENT_STATE_SQL = `(CASE
  WHEN COALESCE(amount_paid, 0) <= 0 THEN 'Unpaid'
  WHEN amount IS NOT NULL AND COALESCE(amount_paid, 0) + 0.005 >= amount THEN 'Paid'
  ELSE 'Part Paid' END)`

export async function GET(req: NextRequest) {
  const auth = await requireStaffAuth()
  if (auth.errorResponse) return auth.errorResponse

  const sp = req.nextUrl.searchParams
  const category = (sp.get('category') || '').trim()
  const status = (sp.get('status') || '').trim()
  const soldBy = (sp.get('soldBy') || '').trim()
  const q = (sp.get('q') || '').trim()
  const from = (sp.get('from') || '').trim()
  const to = (sp.get('to') || '').trim()
  const includeVoided = sp.get('includeVoided') === '1' || sp.get('includeVoided') === 'true'
  const pi = (sp.get('pi') || '').trim()

  const conditions: string[] = []
  const bindings: (string | number)[] = []

  if (!includeVoided) conditions.push('is_voided = 0')
  if (isSalesCategory(category)) {
    conditions.push('category = ?')
    bindings.push(category)
  }
  if (status) {
    if (['Paid', 'Part Paid', 'Unpaid'].includes(status)) {
      conditions.push(`(status = ? OR ${PAYMENT_STATE_SQL} = ?)`)
      bindings.push(status, status)
    } else {
      conditions.push('status = ?')
      bindings.push(status)
    }
  }
  if (soldBy) {
    conditions.push('sold_by = ?')
    bindings.push(soldBy)
  }
  if (q) {
    conditions.push(
      '(customer_name LIKE ? OR customer_phone LIKE ? OR pi_number LIKE ? OR product_or_item LIKE ? OR note LIKE ?)'
    )
    const pat = '%' + q + '%'
    bindings.push(pat, pat, pat, pat, pat)
  }
  if (pi) {
    conditions.push('pi_number = ?')
    bindings.push(pi)
  }
  if (from) {
    conditions.push('sale_date >= ?')
    bindings.push(from)
  }
  if (to) {
    conditions.push('sale_date <= ?')
    bindings.push(to)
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

const INSERT_SQL = `INSERT INTO sales_records (
  id, category, sale_date, pi_number, invoice_id, customer_name, customer_phone, supplier,
  product_or_item, colour, grade, source, qty, list_price, discount, unit_price, amount,
  amount_paid, balance, paid_by, status, sold_by, note,
  created_by_user_id, created_by_username, updated_by_user_id, updated_by_username
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`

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
    const statements: D1PreparedStatement[] = []
    const ids: string[] = []

    for (let i = 0; i < rawRows.length; i++) {
      const raw = { ...rawRows[i] }
      if (!raw.category && body.category) raw.category = body.category
      let n
      try {
        n = normalizeSaleInput(raw, null, { today, soldBy: auth.user.displayName })
      } catch (err) {
        const msg = err instanceof SalesInputError ? err.message : 'Invalid sale line'
        return staffJson({ error: `Line #${i + 1}: ${msg}` }, 400)
      }
      const invoiceId = await resolveInvoiceLink(auth.db, n.invoice_id, n.pi_number)
      const id = crypto.randomUUID()
      ids.push(id)
      statements.push(
        auth.db
          .prepare(INSERT_SQL)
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
            n.source,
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
    }

    await auth.db.batch(statements)

    const placeholders = ids.map(() => '?').join(', ')
    const { results } = await auth.db
      .prepare(`SELECT * FROM sales_records WHERE id IN (${placeholders})`)
      .bind(...ids)
      .all<SalesRecordRow>()

    return staffJson({ sales: results.map(withPaymentState) }, 201)
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to record sale'
    return staffJson({ error: message }, 400)
  }
}
