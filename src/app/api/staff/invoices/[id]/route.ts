import { NextRequest } from 'next/server'
import { requireStaffAuth, staffJson } from '@/lib/staff/auth'
import type { CategoryRow, InvoiceItemRow, InvoiceRow } from '@/lib/staff/db'

export const dynamic = 'force-dynamic'

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffAuth()
  if (auth.errorResponse) return auth.errorResponse

  const { id } = await context.params

  const invoice = await auth.db
    .prepare('SELECT * FROM invoices WHERE id = ? LIMIT 1')
    .bind(id)
    .first<InvoiceRow>()

  if (!invoice) {
    return staffJson({ error: 'Invoice not found' }, 404)
  }

  const [itemsRes, category] = await Promise.all([
    auth.db
      .prepare('SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY sort_order ASC')
      .bind(id)
      .all<InvoiceItemRow>(),
    auth.db
      .prepare('SELECT * FROM categories WHERE key = ? LIMIT 1')
      .bind(invoice.category_key)
      .first<CategoryRow>(),
  ])

  return staffJson({
    invoice,
    items: itemsRes.results,
    category,
  })
}
