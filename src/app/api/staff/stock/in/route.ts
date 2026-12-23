import { NextRequest } from 'next/server'
import { requireAdminAuth, staffJson } from '@/lib/staff/auth'
import { StockInputError, normalizeStockInInput } from '@/lib/staff/stock'
import { stockAuditStatement } from '@/lib/staff/stock-db'

export const dynamic = 'force-dynamic'

/** ADMIN-ONLY: record a Stone In or Gutter In delivery. */
export async function POST(req: NextRequest) {
  const auth = await requireAdminAuth()
  if (auth.errorResponse) return auth.errorResponse
  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
    const v = normalizeStockInInput(body)
    const id = crypto.randomUUID()
    if (v.category === 'stone') {
      await auth.db.batch([
        auth.db
          .prepare(
            `INSERT INTO stone_stock_in (id, entry_date, supplier, product, colour, grade, qty, unit_cost, line_total, notes, created_by_username)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(id, v.entry_date, v.supplier, v.product_or_item, v.colour, v.grade, v.qty, v.unit_cost, v.line_total, v.notes, auth.user.username),
        stockAuditStatement(auth.db, 'stone_in', id, 'created', auth.user.username, v),
      ])
    } else {
      await auth.db.batch([
        auth.db
          .prepare(
            `INSERT INTO gutter_stock_in (id, entry_date, supplier, item, colour, qty, unit_cost, line_total, notes, created_by_username)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(id, v.entry_date, v.supplier, v.product_or_item, v.colour, v.qty, v.unit_cost, v.line_total, v.notes, auth.user.username),
        stockAuditStatement(auth.db, 'gutter_in', id, 'created', auth.user.username, v),
      ])
    }
    return staffJson({ ok: true, id, category: v.category, line_total: v.line_total }, 201)
  } catch (err) {
    if (err instanceof StockInputError) return staffJson({ error: err.message }, 400)
    const message = err instanceof Error ? err.message : 'Failed to record stock-in'
    return staffJson({ error: message }, 500)
  }
}
