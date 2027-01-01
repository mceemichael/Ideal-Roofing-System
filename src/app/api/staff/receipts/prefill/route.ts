import { NextRequest } from 'next/server'
import { requireStaffAuth, staffJson } from '@/lib/staff/auth'
import type { DepositRow, InvoiceItemRow, InvoiceRow } from '@/lib/staff/db'
import {
  mapPaidByToPaymentMethod,
  round2,
  type ReceiptItem,
  type ReceiptRow,
} from '@/lib/staff/receipts'
import {
  allocatedReceiptsForInvoice,
  invoicePaidSummary,
  type PreviousReceiptForInvoice,
} from '@/lib/staff/receipt-allocations'

export const dynamic = 'force-dynamic'

interface SaleRow {
  id: string
  category: string
  sale_date: string | null
  pi_number: string | null
  invoice_id: string | null
  customer_name: string | null
  customer_phone: string | null
  product_or_item: string | null
  colour: string | null
  grade: string | null
  qty: number | null
  unit_price: number | null
  amount: number | null
  amount_paid: number
  paid_by: string | null
  sold_by: string | null
  is_voided: number
}

/**
 * 1-click prefill for a new receipt:
 *   ?invoiceId=... | ?piNumber=... | ?saleId=... | ?depositId=...
 * Returns customer details, description / items (selling rates only), totals and
 * how much has already been receipted for the same PI / sale / deposit.
 * Never returns cost prices or stock quantities.
 */
export async function GET(req: NextRequest) {
  const auth = await requireStaffAuth()
  if (auth.errorResponse) return auth.errorResponse
  const db = auth.db
  const sp = req.nextUrl.searchParams
  const invoiceId = (sp.get('invoiceId') || '').trim()
  const piNumber = (sp.get('piNumber') || '').trim().replace(/^#/, '')
  const saleId = (sp.get('saleId') || '').trim()
  const depositId = (sp.get('depositId') || '').trim()

  try {
    let invoice: InvoiceRow | null = null
    let sale: SaleRow | null = null
    let deposit: DepositRow | null = null
    let source: 'invoice' | 'sale' | 'deposit' | null = null

    if (saleId) {
      sale = await db.prepare('SELECT * FROM sales_records WHERE id = ? LIMIT 1').bind(saleId).first<SaleRow>()
      if (!sale) return staffJson({ error: 'Sale record not found' }, 404)
      source = 'sale'
      if (sale.invoice_id) {
        invoice = await db.prepare('SELECT * FROM invoices WHERE id = ? LIMIT 1').bind(sale.invoice_id).first<InvoiceRow>()
      }
      if (!invoice && sale.pi_number && /^\d+$/.test(sale.pi_number)) {
        invoice = await db
          .prepare('SELECT * FROM invoices WHERE invoice_number = ? ORDER BY created_at DESC LIMIT 1')
          .bind(Number(sale.pi_number))
          .first<InvoiceRow>()
      }
    } else if (depositId) {
      deposit = await db.prepare('SELECT * FROM deposits WHERE id = ? LIMIT 1').bind(depositId).first<DepositRow>()
      if (!deposit) return staffJson({ error: 'Deposit record not found' }, 404)
      source = 'deposit'
      if (deposit.invoice_id) {
        invoice = await db.prepare('SELECT * FROM invoices WHERE id = ? LIMIT 1').bind(deposit.invoice_id).first<InvoiceRow>()
      }
      if (!invoice && /^\d+$/.test(deposit.invoice_number_text || '')) {
        invoice = await db
          .prepare('SELECT * FROM invoices WHERE invoice_number = ? ORDER BY created_at DESC LIMIT 1')
          .bind(Number(deposit.invoice_number_text))
          .first<InvoiceRow>()
      }
    } else if (invoiceId || piNumber) {
      if (invoiceId) {
        invoice = await db.prepare('SELECT * FROM invoices WHERE id = ? LIMIT 1').bind(invoiceId).first<InvoiceRow>()
      } else {
        if (!/^\d+$/.test(piNumber)) return staffJson({ error: 'PI number must be numeric' }, 400)
        invoice = await db
          .prepare(
            "SELECT * FROM invoices WHERE invoice_number = ? ORDER BY (status = 'active') DESC, created_at DESC LIMIT 1"
          )
          .bind(Number(piNumber))
          .first<InvoiceRow>()
      }
      if (!invoice) return staffJson({ error: 'Proforma invoice not found' }, 404)
      source = 'invoice'
    } else {
      return staffJson({ error: 'Provide invoiceId, piNumber, saleId or depositId' }, 400)
    }

    const pi = invoice
      ? String(invoice.invoice_number)
      : sale?.pi_number || (deposit && deposit.invoice_number_text !== 'N/A' ? deposit.invoice_number_text : null) || null

    // Line items (selling rates only)
    let items: ReceiptItem[] = []
    if (invoice) {
      const res = await db
        .prepare('SELECT item_name, quantity, unit, unit_price, amount FROM invoice_items WHERE invoice_id = ? ORDER BY sort_order ASC')
        .bind(invoice.id)
        .all<Pick<InvoiceItemRow, 'item_name' | 'quantity' | 'unit' | 'unit_price' | 'amount'>>()
      items = res.results.map((it) => ({
        name: it.item_name,
        qty: it.quantity,
        unit: it.unit || null,
        unitPrice: it.unit_price,
        amount: it.amount,
      }))
    }

    // Related sales for the same PI (customer-level totals)
    let piSales: SaleRow[] = []
    if (pi) {
      const res = await db
        .prepare('SELECT * FROM sales_records WHERE pi_number = ? AND is_voided = 0 ORDER BY created_at ASC')
        .bind(pi)
        .all<SaleRow>()
      piSales = res.results
    }

    let customerName = ''
    let customerPhone: string | null = null
    let customerAddress: string | null = null
    let description = ''
    let totalOrder = 0
    let paidNow = 0
    let paidBy: string | null = null
    let sourceDate: string | null = null

    if (invoice) {
      customerName = invoice.customer_name
      customerPhone = invoice.customer_phone || null
      customerAddress = [invoice.customer_location, invoice.customer_state].filter(Boolean).join(', ') || null
      totalOrder = invoice.total_cost
      description =
        [invoice.service_desc, invoice.colour ? 'Colour: ' + invoice.colour : '']
          .filter(Boolean)
          .join(' — ') || 'Roofing materials and services as per Proforma Invoice #' + invoice.invoice_number
    }

    if (sale) {
      customerName = sale.customer_name || customerName || piSales.find((s) => s.customer_name)?.customer_name || ''
      customerPhone = sale.customer_phone || customerPhone
      const saleLines = piSales.filter((s) => s.id === sale!.id || (pi && s.pi_number === pi))
      const lines = saleLines.length ? saleLines : [sale]
      if (!invoice) {
        items = lines.map((s) => ({
          name: [s.product_or_item, s.colour, s.grade].filter(Boolean).join(' — ') || 'Item',
          qty: s.qty,
          unit: null,
          unitPrice: s.unit_price,
          amount: s.amount,
        }))
        totalOrder = round2(lines.reduce((a, s) => a + (s.amount ?? 0), 0))
        description = lines
          .map((s) => [s.product_or_item, s.colour, s.grade].filter(Boolean).join(' '))
          .filter(Boolean)
          .join(', ')
      } else if (!customerName) {
        customerName = ''
      }
      paidNow = sale.amount_paid ?? 0
      paidBy = sale.paid_by
      sourceDate = sale.sale_date
      if (!description) description = sale.product_or_item || 'Payment for goods supplied'
    }

    if (deposit) {
      customerName = deposit.client_name || customerName
      if (!invoice) totalOrder = deposit.total_cost
      paidNow = deposit.amount_paid
      sourceDate = deposit.deposit_date
      if (!description) description = 'Payment for roofing materials and services'
    }

    // Previously receipted amounts (non-voided receipts) for the same PI / sale / deposit / invoice
    const prevConditions: string[] = []
    const prevBindings: string[] = []
    if (pi) {
      prevConditions.push('pi_number = ?')
      prevBindings.push(pi)
    }
    if (invoice) {
      prevConditions.push('invoice_id = ?')
      prevBindings.push(invoice.id)
    }
    if (sale) {
      prevConditions.push('sale_id = ?')
      prevBindings.push(sale.id)
    }
    if (deposit) {
      prevConditions.push('deposit_id = ?')
      prevBindings.push(deposit.id)
    }
    let previous: Array<Pick<ReceiptRow, 'id' | 'receipt_number' | 'receipt_date' | 'amount_paid_now' | 'total_paid_to_date'>> = []
    if (prevConditions.length) {
      const res = await db
        .prepare(
          `SELECT id, receipt_number, receipt_date, amount_paid_now, total_paid_to_date FROM receipts
           WHERE is_voided = 0 AND (${prevConditions.join(' OR ')})
           ORDER BY CAST(receipt_number AS INTEGER) ASC`
        )
        .bind(...prevBindings)
        .all<Pick<ReceiptRow, 'id' | 'receipt_number' | 'receipt_date' | 'amount_paid_now' | 'total_paid_to_date'>>()
      previous = res.results
    }
    let previouslyReceipted = round2(previous.reduce((a, r) => a + (Number(r.amount_paid_now) || 0), 0))

    // Multi-PI receipts: add what combined receipts applied to THIS PI (counted by its share only,
    // and never twice if the same receipt is already listed above).
    let paidOnPi: number | null = null
    let previousReceiptsOut: Array<(typeof previous)[number] | PreviousReceiptForInvoice> = previous
    if (invoice) {
      const allocated = await allocatedReceiptsForInvoice(db, invoice.id)
      const seen = new Set(previous.map((r) => r.id))
      const extra = allocated.filter((a) => !seen.has(a.id))
      if (extra.length) {
        previouslyReceipted = round2(previouslyReceipted + extra.reduce((a, r) => a + r.allocated, 0))
        previousReceiptsOut = [...previous, ...extra].sort(
          (a, b) => Number(a.receipt_number) - Number(b.receipt_number)
        )
      }
      paidOnPi = (await invoicePaidSummary(db, invoice.id)).total
    }

    // Amount paid now suggestion
    if (source === 'invoice') {
      if (previouslyReceipted > 0) {
        paidNow = Math.max(0, round2(totalOrder - previouslyReceipted))
      } else {
        const dep = { paid: paidOnPi ?? 0 }
        const salesPaid = round2(piSales.reduce((a, s) => a + (s.amount_paid ?? 0), 0))
        paidNow = Math.max(dep?.paid ?? 0, salesPaid)
        paidBy = piSales.find((s) => s.paid_by)?.paid_by ?? null
      }
    } else if (source === 'sale') {
      // Later receipts for a part-paid sale: suggest the outstanding part of what was paid on the sale record
      if (previouslyReceipted > 0 && paidNow > previouslyReceipted) paidNow = round2(paidNow - previouslyReceipted)
    }
    paidNow = round2(Math.max(0, paidNow))

    const totalPaidToDate = round2(previouslyReceipted + paidNow)

    return staffJson({
      prefill: {
        source,
        invoice_id: invoice?.id ?? null,
        sale_id: sale?.id ?? null,
        deposit_id: deposit?.id ?? null,
        pi_number: pi,
        customer_name: customerName,
        customer_phone: customerPhone,
        customer_address: customerAddress,
        description,
        items,
        total_order_amount: round2(totalOrder),
        amount_paid_now: paidNow,
        previously_receipted: previouslyReceipted,
        total_paid_to_date: totalPaidToDate,
        payment_method: mapPaidByToPaymentMethod(paidBy),
        source_date: sourceDate,
        previous_receipts: previousReceiptsOut,
        paid_on_pi: paidOnPi,
        category_name: invoice
          ? (
              await db
                .prepare('SELECT label FROM categories WHERE key = ? LIMIT 1')
                .bind(invoice.category_key)
                .first<{ label: string }>()
            )?.label ?? invoice.category_key
          : null,
        invoice_voided: invoice ? invoice.status === 'void' : false,
        sale_voided: sale ? sale.is_voided === 1 : false,
      },
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to load prefill data'
    return staffJson({ error: message }, 500)
  }
}
