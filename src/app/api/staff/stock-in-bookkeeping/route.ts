import { NextRequest } from 'next/server'
import { requireStaffAuth, staffJson } from '@/lib/staff/auth'
import { todayIsoDate } from '@/lib/staff/constants'
import {
  BOOKKEEPING_CATEGORIES,
  BookkeepingInputError,
  bookkeepingWhere,
  canVoidBookkeeping,
  normalizeBookkeepingInput,
  type BookkeepingRow,
} from '@/lib/staff/stock-in-bookkeeping'

export const dynamic = 'force-dynamic'

/**
 * Staff stock-in BOOKKEEPING log. Any logged-in staff member (Folake, Jennifer, admins) may list and add.
 * Reads/writes ONLY staff_stock_in_bookkeeping — never the Admin Stock Book tables.
 */
export async function GET(req: NextRequest) {
  const auth = await requireStaffAuth()
  if (auth.errorResponse) return auth.errorResponse
  const sp = req.nextUrl.searchParams
  const { where, bindings } = bookkeepingWhere({
    category: sp.get('category') || '',
    from: sp.get('from') || '',
    to: sp.get('to') || '',
    q: sp.get('q') || '',
    includeVoided: sp.get('includeVoided') === '1',
  })
  try {
    const { results } = await auth.db
      .prepare(`SELECT * FROM staff_stock_in_bookkeeping ${where} ORDER BY entry_date DESC, created_at DESC LIMIT 5000`)
      .bind(...bindings)
      .all<BookkeepingRow>()
    return staffJson({
      entries: results,
      categories: BOOKKEEPING_CATEGORIES,
      canVoid: canVoidBookkeeping(auth.user.role),
      user: { username: auth.user.username, displayName: auth.user.displayName, role: auth.user.role },
    })
  } catch (err) {
    return staffJson({ error: err instanceof Error ? err.message : 'Failed to load stock-in log' }, 500)
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireStaffAuth()
  if (auth.errorResponse) return auth.errorResponse
  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null
    if (!body || typeof body !== 'object') return staffJson({ error: 'Invalid stock-in data' }, 400)
    let v
    try {
      v = normalizeBookkeepingInput(body, todayIsoDate())
    } catch (err) {
      if (err instanceof BookkeepingInputError) return staffJson({ error: err.message }, 400)
      throw err
    }
    const id = crypto.randomUUID()
    await auth.db
      .prepare(
        `INSERT INTO staff_stock_in_bookkeeping (
           id, entry_date, category, item_name, colour, gauge_or_size, quantity, unit, supplier, notes,
           created_by_user_id, created_by_username
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(id, v.entry_date, v.category, v.item_name, v.colour, v.gauge_or_size, v.quantity, v.unit, v.supplier, v.notes,
        auth.user.id, auth.user.username)
      .run()
    const created = await auth.db.prepare('SELECT * FROM staff_stock_in_bookkeeping WHERE id = ?').bind(id).first<BookkeepingRow>()
    return staffJson({ ok: true, entry: created }, 201)
  } catch (err) {
    return staffJson({ error: err instanceof Error ? err.message : 'Failed to record stock-in' }, 500)
  }
}
