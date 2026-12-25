import { NextRequest } from 'next/server'
import { requireAdminAuth, staffJson } from '@/lib/staff/auth'
import type { BookkeepingRow } from '@/lib/staff/stock-in-bookkeeping'

export const dynamic = 'force-dynamic'

/** ADMIN-ONLY soft void (reason required) or restore with { restore: true }. Entries are never deleted. */
export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAdminAuth()
  if (auth.errorResponse) return auth.errorResponse
  const { id } = await context.params
  try {
    const body = (await req.json().catch(() => ({}))) as { reason?: string; restore?: boolean }
    const existing = await auth.db
      .prepare('SELECT * FROM staff_stock_in_bookkeeping WHERE id = ? LIMIT 1')
      .bind(id)
      .first<BookkeepingRow>()
    if (!existing) return staffJson({ error: 'Stock-in entry not found' }, 404)

    if (body.restore === true) {
      if (!existing.is_voided) return staffJson({ error: 'Entry is not voided' }, 409)
      await auth.db
        .prepare(
          `UPDATE staff_stock_in_bookkeeping SET is_voided = 0, void_reason = NULL, voided_by_username = NULL,
             voided_at = NULL, updated_at = datetime('now') WHERE id = ?`
        )
        .bind(id)
        .run()
    } else {
      const reason = String(body.reason || '').trim().slice(0, 500)
      if (!reason) return staffJson({ error: 'A void reason is required' }, 400)
      if (existing.is_voided) return staffJson({ error: 'Entry is already voided' }, 409)
      await auth.db
        .prepare(
          `UPDATE staff_stock_in_bookkeeping SET is_voided = 1, void_reason = ?, voided_by_username = ?,
             voided_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`
        )
        .bind(reason, auth.user.username, id)
        .run()
    }
    const updated = await auth.db.prepare('SELECT * FROM staff_stock_in_bookkeeping WHERE id = ?').bind(id).first<BookkeepingRow>()
    return staffJson({ ok: true, entry: updated })
  } catch (err) {
    return staffJson({ error: err instanceof Error ? err.message : 'Failed to void entry' }, 500)
  }
}
