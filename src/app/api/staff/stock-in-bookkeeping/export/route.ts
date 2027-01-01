import { NextRequest, NextResponse } from 'next/server'
import { requireAdminAuth, staffJson } from '@/lib/staff/auth'
import { bookkeepingCsv, bookkeepingWhere, type BookkeepingRow } from '@/lib/staff/stock-in-bookkeeping'

export const dynamic = 'force-dynamic'

/** ADMIN-ONLY CSV export of the staff stock-in bookkeeping log. */
export async function GET(req: NextRequest) {
  const auth = await requireAdminAuth()
  if (auth.errorResponse) return auth.errorResponse
  const sp = req.nextUrl.searchParams
  const { where, bindings } = bookkeepingWhere({
    category: sp.get('category') || '',
    from: sp.get('from') || '',
    to: sp.get('to') || '',
    q: sp.get('q') || '',
    includeVoided: sp.get('includeVoided') !== '0',
  })
  try {
    const { results } = await auth.db
      .prepare(`SELECT * FROM staff_stock_in_bookkeeping ${where} ORDER BY entry_date DESC, created_at DESC LIMIT 20000`)
      .bind(...bindings)
      .all<BookkeepingRow>()
    return new NextResponse('\ufeff' + bookkeepingCsv(results), {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="staff-stock-in-bookkeeping.csv"',
        'Cache-Control': 'private, no-store',
        'X-Robots-Tag': 'noindex, nofollow',
      },
    })
  } catch (err) {
    return staffJson({ error: err instanceof Error ? err.message : 'Failed to export' }, 500)
  }
}
