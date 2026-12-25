import { NextRequest } from 'next/server'
import { requireStaffAuth, staffJson } from '@/lib/staff/auth'
import { todayIsoDate } from '@/lib/staff/constants'
import {
  SalesInputError,
  SalesRuleError,
  auditStatement,
  diffSale,
  duplicateSaleError,
  hasActiveSaleDuplicate,
  normalizeSaleInput,
  resolveInvoiceLink,
  validateSuppliedAndSource,
  withPaymentState,
  type PiLineCandidate,
  type SalesRecordRow,
} from '@/lib/staff/sales-records'

export const dynamic = 'force-dynamic'

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffAuth()
  if (auth.errorResponse) return auth.errorResponse
  const { id } = await context.params

  const sale = await auth.db
    .prepare('SELECT * FROM sales_records WHERE id = ? LIMIT 1')
    .bind(id)
    .first<SalesRecordRow>()
  if (!sale) return staffJson({ error: 'Sale record not found' }, 404)

  const { results: history } = await auth.db
    .prepare(
      'SELECT id, action, actor_username, changes_json, created_at FROM sales_audit_log WHERE sale_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 200'
    )
    .bind(id)
    .all<{ id: string; action: string; actor_username: string; changes_json: string | null; created_at: string }>()

  return staffJson({ sale: withPaymentState(sale), history })
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffAuth()
  if (auth.errorResponse) return auth.errorResponse
  const { id } = await context.params

  try {
    const existing = await auth.db
      .prepare('SELECT * FROM sales_records WHERE id = ? LIMIT 1')
      .bind(id)
      .first<SalesRecordRow>()
    if (!existing) return staffJson({ error: 'Sale record not found' }, 404)
    if (existing.is_voided) {
      return staffJson({ error: 'This sale record is voided. Ask Admin to restore it before editing.' }, 409)
    }

    const body = (await req.json()) as Record<string, unknown>
    const hasKey = (k: string) => Object.prototype.hasOwnProperty.call(body, k) && body[k] !== undefined

    const suppliedRaw = hasKey('supplied') ? body.supplied : (existing.supplied ?? 'Yes')
    const sourceRaw = hasKey('source') ? body.source : existing.source

    let supplyCheck: { supplied: 'Yes' | 'No'; source: 'From store' | 'Bought in' | null }
    try {
      supplyCheck = validateSuppliedAndSource(suppliedRaw, sourceRaw)
    } catch (err) {
      if (err instanceof SalesRuleError) {
        return staffJson({ error: err.message, code: err.code }, err.status)
      }
      return staffJson({ error: 'Invalid supply information' }, 400)
    }

    if (supplyCheck.supplied === 'No') {
      return staffJson(
        {
          error:
            'ERR_SUPPLIED_REQUIRED: An already-recorded sale cannot be changed to Not supplied. Void this sale and log it as a Deposit instead.',
          code: 'ERR_SUPPLIED_REQUIRED',
        },
        400
      )
    }

    let n
    try {
      n = normalizeSaleInput(body, existing, { today: todayIsoDate(), soldBy: auth.user.displayName })
    } catch (err) {
      const msg = err instanceof SalesInputError ? err.message : 'Invalid sale record'
      return staffJson({ error: msg }, 400)
    }
    n.supplied = supplyCheck.supplied
    n.source = supplyCheck.source

    // Check for duplicate active sale on the same PI + line item (excluding this record)
    if (n.pi_number && n.product_or_item) {
      const { results: activeSales } = await auth.db
        .prepare(
          `SELECT id, pi_number, product_or_item, colour, grade, is_voided
           FROM sales_records
           WHERE is_voided = 0 AND id <> ? AND pi_number IS NOT NULL AND TRIM(pi_number) <> ''`
        )
        .bind(id)
        .all<PiLineCandidate>()
      if (hasActiveSaleDuplicate(n, activeSales ?? [], id)) {
        const err = duplicateSaleError(n.pi_number, n.product_or_item, n.colour, n.grade)
        return staffJson({ error: err.message, code: err.code }, err.status)
      }
    }

    const piChanged = n.pi_number !== existing.pi_number
    const invoiceId =
      n.invoice_id && n.invoice_id !== existing.invoice_id
        ? await resolveInvoiceLink(auth.db, n.invoice_id, null)
        : piChanged
          ? await resolveInvoiceLink(auth.db, null, n.pi_number)
          : existing.invoice_id
    n.invoice_id = invoiceId

    const changes = diffSale(existing, n)
    if (Object.keys(changes).length === 0) {
      return staffJson({ sale: withPaymentState(existing), unchanged: true })
    }

    await auth.db.batch([
      auth.db
        .prepare(
          `UPDATE sales_records SET
             category = ?, sale_date = ?, pi_number = ?, invoice_id = ?, customer_name = ?, customer_phone = ?,
             supplier = ?, product_or_item = ?, colour = ?, grade = ?, source = ?, supplied = ?, qty = ?, list_price = ?,
             discount = ?, unit_price = ?, amount = ?, amount_paid = ?, balance = ?, paid_by = ?, status = ?,
             sold_by = ?, note = ?, updated_by_user_id = ?, updated_by_username = ?, updated_at = datetime('now')
           WHERE id = ?`
        )
        .bind(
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
          n.supplied,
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
          id
        ),
      auditStatement(auth.db, id, 'updated', auth.user.username, changes),
    ])

    const updated = await auth.db
      .prepare('SELECT * FROM sales_records WHERE id = ? LIMIT 1')
      .bind(id)
      .first<SalesRecordRow>()

    return staffJson({ sale: updated ? withPaymentState(updated) : null, changes })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to update sale record'
    return staffJson({ error: message }, 400)
  }
}
