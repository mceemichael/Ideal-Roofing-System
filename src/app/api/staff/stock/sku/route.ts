import { NextRequest } from 'next/server'
import { requireAdminAuth, staffJson } from '@/lib/staff/auth'
import { StockInputError, normalizeSkuInput, type StockCategory } from '@/lib/staff/stock'
import { stockAuditStatement } from '@/lib/staff/stock-db'

export const dynamic = 'force-dynamic'

/** ADMIN-ONLY: add a new Stone, Gutter or Alu Zinc SKU. */
export async function POST(req: NextRequest) {
  const auth = await requireAdminAuth()
  if (auth.errorResponse) return auth.errorResponse
  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
    const v = normalizeSkuInput(body, false)
    const category = v.category as StockCategory
    const table = category === 'stone' ? 'stone_inventory' : category === 'aluzinc' ? 'aluzinc_inventory' : 'gutter_inventory'
    const dup = await auth.db.prepare(`SELECT id FROM ${table} WHERE upper(sku) = ? LIMIT 1`).bind(v.sku).first<{ id: string }>()
    if (dup) return staffJson({ error: `SKU ${v.sku} already exists` }, 409)
    const id = crypto.randomUUID()
    const n = (k: string) => (v[k] === undefined ? null : (v[k] as number | null))
    const t = (k: string) => (v[k] === undefined ? null : (v[k] as string | null))
    if (category === 'stone' || category === 'aluzinc') {
      await auth.db.batch([
        auth.db
          .prepare(
            `INSERT INTO ${category === 'aluzinc' ? 'aluzinc_inventory' : 'stone_inventory'} (id, sku, product, colour, grade, unit, opening_qty, reorder_level, cost_price, selling_price, count_date, notes, updated_by_username)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(id, v.sku, v.product, t('colour'), t('grade'), t('unit'), n('opening_qty'), n('reorder_level'), n('cost_price'), n('selling_price'), t('count_date'), t('notes'), auth.user.username),
        stockAuditStatement(auth.db, category === 'aluzinc' ? 'aluzinc_sku' : 'stone_sku', id, 'created', auth.user.username, v),
      ])
    } else {
      await auth.db.batch([
        auth.db
          .prepare(
            `INSERT INTO gutter_inventory (id, sku, item, tracks_colour, unit, opening_black, opening_white, reorder_level, cost_price, selling_price, count_date, notes, updated_by_username)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(id, v.sku, v.item, v.tracks_colour ?? 1, t('unit'), n('opening_black'), n('opening_white'), n('reorder_level'), n('cost_price'), n('selling_price'), t('count_date'), t('notes'), auth.user.username),
        stockAuditStatement(auth.db, 'gutter_sku', id, 'created', auth.user.username, v),
      ])
    }
    return staffJson({ ok: true, id, sku: v.sku }, 201)
  } catch (err) {
    if (err instanceof StockInputError) return staffJson({ error: err.message }, 400)
    const message = err instanceof Error ? err.message : 'Failed to add SKU'
    return staffJson({ error: message }, 500)
  }
}
