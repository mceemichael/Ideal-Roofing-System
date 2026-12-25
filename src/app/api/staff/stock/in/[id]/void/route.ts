import { NextRequest } from 'next/server'
import { requireAdminAuth, staffJson } from '@/lib/staff/auth'
import { stockAuditStatement } from '@/lib/staff/stock-db'

export const dynamic = 'force-dynamic'

/** ADMIN-ONLY: soft-void a stock-in entry (or restore it with { restore: true }). Body: { category, reason }. */
export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAdminAuth()
  if (auth.errorResponse) return auth.errorResponse
  const { id } = await context.params
  try {
    const body = (await req.json().catch(() => ({}))) as { category?: string; reason?: string; restore?: boolean }
    const category = String(body.category || '').trim().toLowerCase()
    if (category !== 'stone' && category !== 'gutter' && category !== 'aluzinc') return staffJson({ error: 'category must be stone, gutter or aluzinc' }, 400)
    const table = category === 'stone' ? 'stone_stock_in' : category === 'aluzinc' ? 'aluzinc_stock_in' : 'gutter_stock_in'
    const entity = category === 'stone' ? 'stone_in' : category === 'aluzinc' ? 'aluzinc_in' : 'gutter_in'
    const existing = await auth.db
      .prepare(`SELECT id, is_voided, void_reason FROM ${table} WHERE id = ? LIMIT 1`)
      .bind(id)
      .first<{ id: string; is_voided: number; void_reason: string | null }>()
    if (!existing) return staffJson({ error: 'Stock-in entry not found' }, 404)
    const reason = String(body.reason || '').trim()
    if (body.restore === true) {
      if (!existing.is_voided) return staffJson({ error: 'Stock-in entry is not voided' }, 409)
      await auth.db.batch([
        auth.db
          .prepare(`UPDATE ${table} SET is_voided = 0, void_reason = NULL, updated_at = datetime('now') WHERE id = ?`)
          .bind(id),
        stockAuditStatement(auth.db, entity, id, 'restored', auth.user.username, { previous_void_reason: existing.void_reason, reason: reason || null }),
      ])
    } else {
      if (!reason) return staffJson({ error: 'A void reason is required' }, 400)
      if (existing.is_voided) return staffJson({ error: 'Stock-in entry is already voided' }, 409)
      await auth.db.batch([
        auth.db
          .prepare(`UPDATE ${table} SET is_voided = 1, void_reason = ?, updated_at = datetime('now') WHERE id = ?`)
          .bind(reason, id),
        stockAuditStatement(auth.db, entity, id, 'voided', auth.user.username, { reason }),
      ])
    }
    return staffJson({ ok: true })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to void stock-in entry'
    return staffJson({ error: message }, 500)
  }
}
