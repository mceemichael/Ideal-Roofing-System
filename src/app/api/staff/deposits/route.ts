import { NextRequest } from 'next/server'
import { requireStaffAuth, staffJson } from '@/lib/staff/auth'
import { todayIsoDate } from '@/lib/staff/constants'
import type { DepositRow, InvoiceRow } from '@/lib/staff/db'
import { computeDepositBalance } from '@/lib/staff/math'
import { recalcInvoiceDepositBalances } from '@/lib/staff/receipt-deposits'
import {
  duplicateDepositError,
  duplicateSaleError,
  hasActiveDepositDuplicate,
  hasActiveSaleDuplicate,
  normalizePiKey,
  type PiLineCandidate,
} from '@/lib/staff/sales-supplied-dedupe'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const auth = await requireStaffAuth()
  if (auth.errorResponse) return auth.errorResponse

  const sp = req.nextUrl.searchParams
  const q = (sp.get('q') || '').trim()
  const status = (sp.get('status') || '').trim()
  const supplyStatus = (sp.get('supplyStatus') || '').trim()

  const conditions: string[] = []
  const bindings: (string | number)[] = []

  if (q) {
    conditions.push('(client_name LIKE ? OR invoice_number_text LIKE ? OR notes LIKE ? OR product_or_item LIKE ?)')
    const pat = `%${q}%`
    bindings.push(pat, pat, pat, pat)
  }
  if (status === 'Delivered' || status === 'Not Delivered') {
    conditions.push('delivery_status = ?')
    bindings.push(status)
  }
  if (supplyStatus === 'Pending' || supplyStatus === 'Supplied') {
    conditions.push('supply_status = ?')
    bindings.push(supplyStatus)
  }

  const where = conditions.length ? 'WHERE ' + conditions.join(' AND ') : ''
  const { results } = await auth.db
    .prepare(`SELECT * FROM deposits ${where} ORDER BY deposit_date DESC, created_at DESC LIMIT 250`)
    .bind(...bindings)
    .all<DepositRow>()

  return staffJson({ deposits: results })
}

export async function POST(req: NextRequest) {
  const auth = await requireStaffAuth()
  if (auth.errorResponse) return auth.errorResponse

  try {
    const body = (await req.json()) as {
      depositDate?: string
      clientName?: string
      invoiceId?: string | null
      invoiceNumberText?: string
      totalCost?: number
      amountPaid?: number
      deliveryStatus?: 'Delivered' | 'Not Delivered'
      notes?: string
      productOrItem?: string | null
      colour?: string | null
      grade?: string | null
      qty?: number | null
      unitPrice?: number | null
      saleCategory?: string | null
      customerPhone?: string | null
      soldBy?: string | null
    }

    const depositDate = (body.depositDate || todayIsoDate()).trim()
    if (!/^\d{4}-\d{2}-\d{2}$/.test(depositDate)) {
      return staffJson({ error: 'Deposit date must be in YYYY-MM-DD format' }, 400)
    }

    let clientName = (body.clientName || '').trim()
    let invoiceId: string | null = body.invoiceId ? String(body.invoiceId).trim() : null
    let invoiceNumberText = (body.invoiceNumberText || 'N/A').trim() || 'N/A'
    let totalCost = Math.round(Number(body.totalCost ?? 0))

    if (invoiceId) {
      const inv = await auth.db
        .prepare('SELECT * FROM invoices WHERE id = ? LIMIT 1')
        .bind(invoiceId)
        .first<InvoiceRow>()
      if (!inv) {
        return staffJson({ error: 'Linked invoice not found' }, 404)
      }
      clientName = clientName || inv.customer_name
      invoiceNumberText = String(inv.invoice_number)
      totalCost = inv.total_cost
    }

    if (!clientName) {
      return staffJson({ error: 'Client name is required' }, 400)
    }

    const productOrItem = (body.productOrItem || '').trim() || null
    const colour = (body.colour || '').trim() || null
    const grade = (body.grade || '').trim() || null
    const qty = body.qty !== undefined && body.qty !== null && Number.isFinite(Number(body.qty)) ? Number(body.qty) : null
    const unitPrice =
      body.unitPrice !== undefined && body.unitPrice !== null && Number.isFinite(Number(body.unitPrice))
        ? Number(body.unitPrice)
        : null
    const saleCategory = (body.saleCategory || '').trim() || null
    const customerPhone = (body.customerPhone || '').trim() || null
    const soldBy = (body.soldBy || '').trim() || null

    // Enforce PI + line-item deduplication across both Sales and Deposits when PI & item are specified
    if (normalizePiKey(invoiceNumberText) && productOrItem) {
      const candidate: PiLineCandidate = {
        pi_number: invoiceNumberText,
        product_or_item: productOrItem,
        colour,
        grade,
      }
      const [activeSalesRes, existingDepsRes] = await Promise.all([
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
          .all<PiLineCandidate>(),
      ])

      if (hasActiveSaleDuplicate(candidate, activeSalesRes.results ?? [])) {
        const err = duplicateSaleError(invoiceNumberText, productOrItem, colour, grade)
        return staffJson({ error: err.message, code: err.code }, err.status)
      }
      if (hasActiveDepositDuplicate(candidate, existingDepsRes.results ?? [])) {
        const err = duplicateDepositError(invoiceNumberText, productOrItem, colour, grade)
        return staffJson({ error: err.message, code: err.code }, err.status)
      }
    }

    const amountPaid = Math.round(Number(body.amountPaid ?? 0))
    const balanceAmount = computeDepositBalance(totalCost, amountPaid)
    const deliveryStatus = body.deliveryStatus === 'Delivered' ? 'Delivered' : 'Not Delivered'
    const supplyStatus = deliveryStatus === 'Delivered' ? 'Supplied' : 'Pending'
    const notes = (body.notes || '').trim()

    const id = crypto.randomUUID()
    await auth.db
      .prepare(
        `INSERT INTO deposits (
           id, deposit_date, client_name, invoice_id, invoice_number_text,
           total_cost, amount_paid, balance_amount, delivery_status, notes,
           created_by_user_id, product_or_item, colour, grade, qty, unit_price,
           sale_category, customer_phone, sold_by, supply_status
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        id,
        depositDate,
        clientName,
        invoiceId,
        invoiceNumberText,
        totalCost,
        amountPaid,
        balanceAmount,
        deliveryStatus,
        notes,
        auth.user.id,
        productOrItem,
        colour,
        grade,
        qty,
        unitPrice,
        saleCategory,
        customerPhone,
        soldBy,
        supplyStatus
      )
      .run()

    if (invoiceId) await recalcInvoiceDepositBalances(auth.db, invoiceId)

    const created = await auth.db
      .prepare('SELECT * FROM deposits WHERE id = ?')
      .bind(id)
      .first<DepositRow>()

    return staffJson({ deposit: created }, 201)
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to create deposit'
    return staffJson({ error: message }, 400)
  }
}
