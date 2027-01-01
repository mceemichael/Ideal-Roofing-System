import { NextRequest } from 'next/server'
import { requireAdminAuth, staffJson } from '@/lib/staff/auth'
import type { PriceItemRow } from '@/lib/staff/db'

export const dynamic = 'force-dynamic'

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminAuth()
  if (auth.errorResponse) return auth.errorResponse

  const { id } = await context.params
  try {
    const existing = await auth.db
      .prepare('SELECT * FROM price_items WHERE id = ?')
      .bind(id)
      .first<PriceItemRow>()

    if (!existing) {
      return staffJson({ error: 'Price item not found' }, 404)
    }

    const body = (await req.json()) as {
      name?: string
      unit?: string
      unitPrice?: number
      active?: boolean
      sortOrder?: number
    }

    const name = body.name !== undefined ? body.name.trim() : existing.name
    const unit = body.unit !== undefined ? body.unit.trim() : existing.unit
    const unitPrice =
      body.unitPrice !== undefined ? Math.round(Number(body.unitPrice)) : existing.unit_price
    const active = body.active !== undefined ? (body.active ? 1 : 0) : existing.active
    const sortOrder =
      body.sortOrder !== undefined && Number.isFinite(Number(body.sortOrder))
        ? Math.round(Number(body.sortOrder))
        : existing.sort_order

    if (!name || !unit) {
      return staffJson({ error: 'Item name and unit cannot be empty' }, 400)
    }
    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      return staffJson({ error: 'Unit price must be zero or greater' }, 400)
    }

    await auth.db
      .prepare(
        `UPDATE price_items
         SET name = ?, unit = ?, unit_price = ?, active = ?, sort_order = ?, updated_at = datetime('now')
         WHERE id = ?`
      )
      .bind(name, unit, unitPrice, active, sortOrder, id)
      .run()

    const updated = await auth.db
      .prepare('SELECT * FROM price_items WHERE id = ?')
      .bind(id)
      .first<PriceItemRow>()

    return staffJson({ item: updated })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to update price item'
    return staffJson({ error: message }, 500)
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminAuth()
  if (auth.errorResponse) return auth.errorResponse

  const { id } = await context.params
  await auth.db
    .prepare("UPDATE price_items SET active = 0, updated_at = datetime('now') WHERE id = ?")
    .bind(id)
    .run()

  return staffJson({ ok: true })
}
