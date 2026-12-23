import { NextRequest } from 'next/server'
import { requireAdminAuth, staffJson } from '@/lib/staff/auth'
import { auditStatement, withPaymentState, type SalesRecordRow } from '@/lib/staff/sales-records'

export const dynamic = 'force-dynamic'

/** Admin-only soft void (or restore with { restore: true }) so sales records are never silently erased. */
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminAuth()
  if (auth.errorResponse) return auth.errorResponse
  const { id } = await context.params

  try {
    const body = (await req.json().catch(() => ({}))) as { reason?: string; restore?: boolean }
    const restore = body.restore === true
    const reason = (body.reason || '').trim()

    const existing = await auth.db
      .prepare('SELECT * FROM sales_records WHERE id = ? LIMIT 1')
      .bind(id)
      .first<SalesRecordRow>()
    if (!existing) return staffJson({ error: 'Sale record not found' }, 404)

    if (restore) {
      if (!existing.is_voided) return staffJson({ error: 'Sale record is not voided' }, 409)
      await auth.db.batch([
        auth.db
          .prepare(
            `UPDATE sales_records SET is_voided = 0, void_reason = NULL, voided_at = NULL, voided_by_username = NULL,
               updated_by_user_id = ?, updated_by_username = ?, updated_at = datetime('now') WHERE id = ?`
          )
          .bind(auth.user.id, auth.user.username, id),
        auditStatement(auth.db, id, 'restored', auth.user.username, {
          previous_void_reason: existing.void_reason,
          reason: reason || null,
        }),
      ])
    } else {
      if (!reason) return staffJson({ error: 'A void reason is required' }, 400)
      if (existing.is_voided) return staffJson({ error: 'Sale record is already voided' }, 409)
      await auth.db.batch([
        auth.db
          .prepare(
            `UPDATE sales_records SET is_voided = 1, void_reason = ?, voided_at = datetime('now'), voided_by_username = ?,
               updated_by_user_id = ?, updated_by_username = ?, updated_at = datetime('now') WHERE id = ?`
          )
          .bind(reason, auth.user.username, auth.user.id, auth.user.username, id),
        auditStatement(auth.db, id, 'voided', auth.user.username, { reason }),
      ])
    }

    const updated = await auth.db
      .prepare('SELECT * FROM sales_records WHERE id = ? LIMIT 1')
      .bind(id)
      .first<SalesRecordRow>()
    return staffJson({ ok: true, sale: updated ? withPaymentState(updated) : null })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to void sale record'
    return staffJson({ error: message }, 500)
  }
}
