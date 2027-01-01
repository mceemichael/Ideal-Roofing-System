// Server-side loading of the Proforma Invoices linked to an E-Receipt, so the receipt
// print page can name the PDF <Client>_Receipt_<Product>_<Receipt No> from the PI's
// category and line items (receipts themselves store no category).

import type { ReceiptLinkedInvoice } from '@/lib/staff/pdf-filename'

interface LinkedInvoiceRow {
  id: string
  invoice_number: number
  category_key: string
  service_desc: string
}

/**
 * Linked invoices in order: the receipt's own invoice first (single-PI receipts), then its
 * allocations in attachment order (multi-PI receipts). Missing invoices are skipped.
 */
export async function loadReceiptLinkedInvoices(
  db: D1Database,
  receipt: { invoice_id: string | null },
  allocations: ReadonlyArray<{ invoice_id: string }>,
): Promise<ReceiptLinkedInvoice[]> {
  const ids: string[] = []
  if (receipt.invoice_id) ids.push(receipt.invoice_id)
  for (const a of allocations) if (a.invoice_id && !ids.includes(a.invoice_id)) ids.push(a.invoice_id)
  if (ids.length === 0) return []

  const placeholders = ids.map(() => '?').join(', ')
  const [invRes, itemRes] = await Promise.all([
    db
      .prepare(
        'SELECT id, invoice_number, category_key, service_desc FROM invoices WHERE id IN (' + placeholders + ')',
      )
      .bind(...ids)
      .all<LinkedInvoiceRow>(),
    db
      .prepare(
        'SELECT invoice_id, item_name FROM invoice_items WHERE invoice_id IN (' +
          placeholders +
          ') ORDER BY sort_order ASC',
      )
      .bind(...ids)
      .all<{ invoice_id: string; item_name: string }>(),
  ])

  const byId = new Map((invRes.results ?? []).map((r) => [r.id, r]))
  const out: ReceiptLinkedInvoice[] = []
  for (const id of ids) {
    const inv = byId.get(id)
    if (!inv) continue
    out.push({
      invoice_number: inv.invoice_number,
      category_key: inv.category_key,
      service_desc: inv.service_desc,
      items: (itemRes.results ?? []).filter((it) => it.invoice_id === id).map((it) => it.item_name),
    })
  }
  return out
}
