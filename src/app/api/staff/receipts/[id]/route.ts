import { NextRequest } from 'next/server'
import { requireStaffAuth, staffJson } from '@/lib/staff/auth'
import { receiptOut, type ReceiptRow } from '@/lib/staff/receipts'
import { loadReceiptAllocations } from '@/lib/staff/receipt-allocations'

export const dynamic = 'force-dynamic'

/** One receipt by id (or by receipt number). */
export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffAuth()
  if (auth.errorResponse) return auth.errorResponse
  const { id } = await context.params

  try {
    const row = await auth.db
      .prepare('SELECT * FROM receipts WHERE id = ? OR receipt_number = ? LIMIT 1')
      .bind(id, id.replace(/^#/, ''))
      .first<ReceiptRow>()
    if (!row) return staffJson({ error: 'Receipt not found' }, 404)
    const allocations = await loadReceiptAllocations(auth.db, row.id)
    return staffJson({ receipt: { ...receiptOut(row), allocations } })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to load receipt'
    return staffJson({ error: message }, 500)
  }
}
