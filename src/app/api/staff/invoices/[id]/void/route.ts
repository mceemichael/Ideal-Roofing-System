import { NextRequest } from 'next/server'
import { requireAdminAuth, staffJson } from '@/lib/staff/auth'
import type { InvoiceRow } from '@/lib/staff/db'

export const dynamic = 'force-dynamic'

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminAuth()
  if (auth.errorResponse) return auth.errorResponse

  const { id } = await context.params

  try {
    const body = (await req.json()) as { reason?: string }
    const reason = (body.reason || '').trim()
    if (!reason) {
      return staffJson({ error: 'A void reason is required' }, 400)
    }

    const existing = await auth.db
      .prepare('SELECT * FROM invoices WHERE id = ? LIMIT 1')
      .bind(id)
      .first<InvoiceRow>()

    if (!existing) {
      return staffJson({ error: 'Invoice not found' }, 404)
    }
    if (existing.status === 'void') {
      return staffJson({ error: 'Invoice is already voided' }, 409)
    }

    await auth.db
      .prepare(
        "UPDATE invoices SET status = 'void', void_reason = ?, voided_at = datetime('now') WHERE id = ?"
      )
      .bind(reason, id)
      .run()

    return staffJson({ ok: true })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to void invoice'
    return staffJson({ error: message }, 500)
  }
}
