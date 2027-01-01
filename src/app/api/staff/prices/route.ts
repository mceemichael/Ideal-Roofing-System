import { NextRequest } from 'next/server'
import { requireAdminAuth, requireStaffAuth, staffJson } from '@/lib/staff/auth'
import { VALID_CATEGORY_KEYS } from '@/lib/staff/constants'
import type { PriceItemRow } from '@/lib/staff/db'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const auth = await requireStaffAuth()
  if (auth.errorResponse) return auth.errorResponse

  const category = req.nextUrl.searchParams.get('category') || ''
  const includeInactive = req.nextUrl.searchParams.get('includeInactive') === '1'

  const conditions: string[] = []
  const bindings: (string | number)[] = []

  if (category) {
    conditions.push('category_key = ?')
    bindings.push(category)
  }
  if (!includeInactive) {
    conditions.push('active = 1')
  }

  const where = conditions.length ? 'WHERE ' + conditions.join(' AND ') : ''
  const { results } = await auth.db
    .prepare(`SELECT * FROM price_items ${where} ORDER BY category_key, sort_order ASC, name ASC`)
    .bind(...bindings)
    .all<PriceItemRow>()

  return staffJson({ items: results })
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminAuth()
  if (auth.errorResponse) return auth.errorResponse

  try {
    const body = (await req.json()) as {
      categoryKey?: string
      name?: string
      unit?: string
      unitPrice?: number
      sortOrder?: number
    }

    const categoryKey = (body.categoryKey || '').trim()
    const name = (body.name || '').trim()
    const unit = (body.unit || '').trim()
    const unitPrice = Math.round(Number(body.unitPrice))
    const sortOrder = Number.isFinite(Number(body.sortOrder)) ? Math.round(Number(body.sortOrder)) : 500

    if (!(VALID_CATEGORY_KEYS as readonly string[]).includes(categoryKey)) {
      return staffJson({ error: 'Invalid category' }, 400)
    }
    if (!name || !unit) {
      return staffJson({ error: 'Item name and unit are required' }, 400)
    }
    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      return staffJson({ error: 'Unit price must be zero or greater' }, 400)
    }

    const id = crypto.randomUUID()
    await auth.db
      .prepare(
        `INSERT INTO price_items (id, category_key, name, unit, unit_price, active, sort_order, updated_at)
         VALUES (?, ?, ?, ?, ?, 1, ?, datetime('now'))`
      )
      .bind(id, categoryKey, name, unit, unitPrice, sortOrder)
      .run()

    const created = await auth.db
      .prepare('SELECT * FROM price_items WHERE id = ?')
      .bind(id)
      .first<PriceItemRow>()

    return staffJson({ item: created }, 201)
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to create price item'
    return staffJson({ error: message }, 500)
  }
}
