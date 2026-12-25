import { NextRequest } from 'next/server'
import { requireStaffAuth, staffJson } from '@/lib/staff/auth'
import type { InvoiceItemRow, InvoiceRow } from '@/lib/staff/db'

export const dynamic = 'force-dynamic'

/**
 * "Pull from PI #" lookup. ?number=38001 returns matching proforma invoices with their
 * line items (selling rates only) and any sales already recorded against that PI number.
 * Without ?number, returns the most recent invoices for the picker.
 */
export async function GET(req: NextRequest) {
  const auth = await requireStaffAuth()
  if (auth.errorResponse) return auth.errorResponse

  const number = (req.nextUrl.searchParams.get('number') || '').trim()

  let invoices: Array<InvoiceRow & { category_label?: string }> = []
  if (number) {
    const res = await auth.db
      .prepare(
        `SELECT i.*, c.label AS category_label FROM invoices i
         JOIN categories c ON c.key = i.category_key
         WHERE CAST(i.invoice_number AS TEXT) LIKE ?
         ORDER BY i.created_at DESC LIMIT 20`
      )
      .bind('%' + number + '%')
      .all<InvoiceRow & { category_label?: string }>()
    invoices = res.results
  } else {
    const res = await auth.db
      .prepare(
        `SELECT i.*, c.label AS category_label FROM invoices i
         JOIN categories c ON c.key = i.category_key
         ORDER BY i.created_at DESC LIMIT 30`
      )
      .all<InvoiceRow & { category_label?: string }>()
    invoices = res.results
  }

  const out = []
  for (const inv of invoices) {
    const items = await auth.db
      .prepare(
        'SELECT id, item_name, quantity, unit, unit_price, amount, list_unit_price, is_custom FROM invoice_items WHERE invoice_id = ? ORDER BY sort_order ASC'
      )
      .bind(inv.id)
      .all<Pick<InvoiceItemRow, 'id' | 'item_name' | 'quantity' | 'unit' | 'unit_price' | 'amount' | 'list_unit_price' | 'is_custom'>>()
    out.push({
      id: inv.id,
      invoice_number: inv.invoice_number,
      category_key: inv.category_key,
      category_label: inv.category_label,
      issue_date: inv.issue_date,
      customer_name: inv.customer_name,
      customer_phone: inv.customer_phone,
      prepared_by: inv.prepared_by,
      colour: inv.colour,
      gauge: inv.gauge,
      discount_amount: inv.discount_amount,
      total_cost: inv.total_cost,
      status: inv.status,
      items: items.results,
    })
  }

  let existingSales: Array<{ id: string; category: string; product_or_item: string | null; amount: number | null }> = []
  if (number) {
    const res = await auth.db
      .prepare(
        'SELECT id, category, product_or_item, amount, is_voided FROM sales_records WHERE pi_number = ? ORDER BY created_at ASC'
      )
      .bind(number)
      .all<{ id: string; category: string; product_or_item: string | null; amount: number | null }>()
    existingSales = res.results
  }

  return staffJson({ invoices: out, existingSales })
}
