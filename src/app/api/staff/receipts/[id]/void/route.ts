import { NextRequest } from 'next/server'
import { requireAdminAuth, staffJson } from '@/lib/staff/auth'
import { receiptOut, type ReceiptRow } from '@/lib/staff/receipts'
import { syncDepositForReceipt } from '@/lib/staff/receipt-deposits'
import { loadReceiptAllocations } from '@/lib/staff/receipt-allocations'

export const dynamic = 'force-dynamic'

/** Admin-only soft void (requires reason) or restore with { restore: true }. Receipts are never deleted. */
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
    const reason = String(body.reason || '').trim().slice(0, 500)

    const existing = await auth.db
      .prepare('SELECT * FROM receipts WHERE id = ? OR receipt_number = ? LIMIT 1')
      .bind(id, id)
      .first<ReceiptRow>()
    if (!existing) return staffJson({ error: 'Receipt not found' }, 404)

    if (restore) {
      if (!existing.is_voided) return staffJson({ error: 'Receipt is not voided' }, 409)
      await auth.db
        .prepare(
          `UPDATE receipts SET is_voided = 0, void_reason = NULL, voided_at = NULL, voided_by_username = NULL,
             updated_at = datetime('now') WHERE id = ?`
        )
        .bind(existing.id)
        .run()
    } else {
      if (!reason) return staffJson({ error: 'A void reason is required' }, 400)
      if (existing.is_voided) return staffJson({ error: 'Receipt is already voided' }, 409)
      await auth.db
        .prepare(
          `UPDATE receipts SET is_voided = 1, void_reason = ?, voided_at = datetime('now'), voided_by_username = ?,
             updated_at = datetime('now') WHERE id = ?`
        )
        .bind(reason, auth.user.username, existing.id)
        .run()
    }

    // Void removes the mirrored deposit on the PI; restore brings it back.
    let depositSync: string = 'skipped'
    try {
      depositSync = await syncDepositForReceipt(auth.db, existing.id, auth.user.id)
    } catch {
      depositSync = 'failed'
    }

    const updated = await auth.db.prepare('SELECT * FROM receipts WHERE id = ?').bind(existing.id).first<ReceiptRow>()
    const allocations = updated ? await loadReceiptAllocations(auth.db, updated.id) : []
    return staffJson({ ok: true, receipt: updated ? { ...receiptOut(updated), allocations } : null, depositSync })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to void receipt'
    return staffJson({ error: message }, 500)
  }
}
