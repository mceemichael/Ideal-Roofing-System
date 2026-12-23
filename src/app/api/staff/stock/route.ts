import { requireAdminAuth, staffJson } from '@/lib/staff/auth'
import { loadStockBook } from '@/lib/staff/stock-db'

export const dynamic = 'force-dynamic'

/** ADMIN-ONLY: live stock book (stone + gutter inventory, stock-in logs, summary, unmatched sales). */
export async function GET() {
  const auth = await requireAdminAuth()
  if (auth.errorResponse) return auth.errorResponse
  try {
    const data = await loadStockBook(auth.db)
    return staffJson(data)
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to load stock book'
    return staffJson({ error: message }, 500)
  }
}
