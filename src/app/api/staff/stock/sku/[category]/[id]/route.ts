import { NextRequest } from 'next/server'
import { requireAdminAuth, staffJson } from '@/lib/staff/auth'
import { StockInputError, normalizeSkuInput } from '@/lib/staff/stock'
import { stockAuditStatement } from '@/lib/staff/stock-db'

export const dynamic = 'force-dynamic'

const STONE_FIELDS = ['product', 'colour', 'grade', 'unit', 'opening_qty', 'reorder_level', 'cost_price', 'selling_price', 'count_date', 'notes']
const GUTTER_FIELDS = ['item', 'tracks_colour', 'unit', 'opening_black', 'opening_white', 'reorder_level', 'cost_price', 'selling_price', 'count_date', 'notes']

/** ADMIN-ONLY: update a SKU (physical recount = opening_* + count_date, reorder level, cost, selling, notes...). */
export async function PATCH(req: NextRequest, context: { params: Promise<{ category: string; id: string }> }) {
  const auth = await requireAdminAuth()
  if (auth.errorResponse) return auth.errorResponse
  const { category: rawCat, id } = await context.params
  const category = rawCat.toLowerCase()
  if (category !== 'stone' && category !== 'gutter' && category !== 'aluzinc') return staffJson({ error: 'category must be stone, gutter or aluzinc' }, 400)
  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
    const v = normalizeSkuInput({ ...body, category }, true)
    const table = category === 'stone' ? 'stone_inventory' : category === 'aluzinc' ? 'aluzinc_inventory' : 'gutter_inventory'
    const allowed = category === 'gutter' ? GUTTER_FIELDS : STONE_FIELDS
    const existing = await auth.db.prepare(`SELECT * FROM ${table} WHERE id = ? LIMIT 1`).bind(id).first<Record<string, unknown>>()
    if (!existing) return staffJson({ error: 'SKU not found' }, 404)

    const sets: string[] = []
    const binds: (string | number | null)[] = []
    const changes: Record<string, { from: unknown; to: unknown }> = {}
    for (const f of allowed) {
      if (!(f in v)) continue
      const next = v[f] as string | number | null
      if ((existing[f] ?? null) === (next ?? null)) continue
      sets.push(`${f} = ?`)
      binds.push(next ?? null)
      changes[f] = { from: existing[f] ?? null, to: next ?? null }
    }
    if (!sets.length) return staffJson({ ok: true, unchanged: true })
    sets.push('updated_by_username = ?', "updated_at = datetime('now')")
    binds.push(auth.user.username, id)
    await auth.db.batch([
      auth.db.prepare(`UPDATE ${table} SET ${sets.join(', ')} WHERE id = ?`).bind(...binds),
      stockAuditStatement(auth.db, category === 'stone' ? 'stone_sku' : category === 'aluzinc' ? 'aluzinc_sku' : 'gutter_sku', id, 'updated', auth.user.username, changes),
    ])
    const updated = await auth.db.prepare(`SELECT * FROM ${table} WHERE id = ? LIMIT 1`).bind(id).first()
    return staffJson({ ok: true, sku: updated })
  } catch (err) {
    if (err instanceof StockInputError) return staffJson({ error: err.message }, 400)
    const message = err instanceof Error ? err.message : 'Failed to update SKU'
    return staffJson({ error: message }, 500)
  }
}
