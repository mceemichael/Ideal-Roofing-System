/**
 * Staff Stock-In bookkeeping log (Folake, Jennifer and admins).
 * Completely separate from the Admin Stock Book: entries here never change
 * warehouse inventory, stock-in tables or the stock audit log.
 */

export const BOOKKEEPING_CATEGORIES = ['Stone-Coated', 'Gutter', 'Alu Zinc', 'Aluminium', 'Roof Paint', 'Other'] as const
export type BookkeepingCategory = (typeof BOOKKEEPING_CATEGORIES)[number]

export const BOOKKEEPING_UNITS = ['sqm', 'pcs', 'mts', 'bundle', 'pack', 'length', 'roll', 'tin', 'drum', 'litre', 'kg', 'lot'] as const

export interface BookkeepingRow {
  id: string
  entry_date: string
  category: BookkeepingCategory
  item_name: string
  colour: string | null
  gauge_or_size: string | null
  quantity: number
  unit: string | null
  supplier: string | null
  notes: string | null
  is_voided: number
  void_reason: string | null
  voided_by_username: string | null
  voided_at: string | null
  created_by_user_id: string | null
  created_by_username: string
  created_at: string
  updated_at: string
}

export class BookkeepingInputError extends Error {}

function text(v: unknown, max: number): string | null {
  if (v === null || v === undefined) return null
  const s = String(v).trim().replace(/\s+/g, ' ')
  if (!s) return null
  return s.slice(0, max)
}

export interface NormalizedBookkeepingInput {
  entry_date: string
  category: BookkeepingCategory
  item_name: string
  colour: string | null
  gauge_or_size: string | null
  quantity: number
  unit: string | null
  supplier: string | null
  notes: string | null
}

export function normalizeBookkeepingInput(body: Record<string, unknown>, today: string): NormalizedBookkeepingInput {
  const g = (...keys: string[]) => {
    for (const k of keys) if (body[k] !== undefined) return body[k]
    return undefined
  }
  const entry_date = text(g('entry_date', 'entryDate', 'date'), 10) || today
  if (!/^\d{4}-\d{2}-\d{2}$/.test(entry_date) || Number.isNaN(Date.parse(entry_date + 'T00:00:00Z'))) {
    throw new BookkeepingInputError('Date must be in YYYY-MM-DD format')
  }
  const catRaw = (text(g('category'), 40) || '').toLowerCase().replace(/[\s_-]+/g, '')
  const category = BOOKKEEPING_CATEGORIES.find((c) => c.toLowerCase().replace(/[\s_-]+/g, '') === catRaw)
  if (!category) {
    throw new BookkeepingInputError('Category must be one of: ' + BOOKKEEPING_CATEGORIES.join(', '))
  }
  const item_name = text(g('item_name', 'itemName', 'item'), 150)
  if (!item_name) throw new BookkeepingInputError('Item name is required')

  const qtyRaw = g('quantity', 'qty')
  const quantity = typeof qtyRaw === 'string' ? Number(qtyRaw.replace(/,/g, '').trim()) : Number(qtyRaw)
  if (!Number.isFinite(quantity) || quantity <= 0) {
    throw new BookkeepingInputError('Quantity must be greater than zero')
  }

  return {
    entry_date,
    category,
    item_name,
    colour: text(g('colour', 'color'), 80),
    gauge_or_size: text(g('gauge_or_size', 'gaugeOrSize', 'gauge', 'size'), 60),
    quantity: Math.round(quantity * 1000) / 1000,
    unit: text(g('unit'), 30),
    supplier: text(g('supplier'), 120),
    notes: text(g('notes', 'note'), 500),
  }
}

/** Only admins may void bookkeeping entries. Any logged-in staff member may record and view. */
export function canVoidBookkeeping(role: string): boolean {
  return role === 'admin'
}

export function bookkeepingCsv(rows: BookkeepingRow[]): string {
  const cell = (v: unknown) => {
    if (v === null || v === undefined) return ''
    const s = String(v)
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
  }
  const header = ['Date', 'Category', 'Item', 'Colour', 'Gauge / Size', 'Quantity', 'Unit', 'Supplier', 'Notes', 'Entered by', 'Voided', 'Void reason']
  const lines = [header.map(cell).join(',')]
  for (const r of rows) {
    lines.push(
      [r.entry_date, r.category, r.item_name, r.colour, r.gauge_or_size, r.quantity, r.unit, r.supplier, r.notes,
        r.created_by_username, r.is_voided ? 'Yes' : 'No', r.void_reason].map(cell).join(',')
    )
  }
  return lines.join('\r\n') + '\r\n'
}

export interface BookkeepingFilters {
  category?: string
  from?: string
  to?: string
  q?: string
  includeVoided?: boolean
}

export function bookkeepingWhere(f: BookkeepingFilters): { where: string; bindings: (string | number)[] } {
  const conditions: string[] = []
  const bindings: (string | number)[] = []
  if (!f.includeVoided) conditions.push('is_voided = 0')
  if (f.category && (BOOKKEEPING_CATEGORIES as readonly string[]).includes(f.category)) {
    conditions.push('category = ?')
    bindings.push(f.category)
  }
  if (f.from && /^\d{4}-\d{2}-\d{2}$/.test(f.from)) {
    conditions.push('entry_date >= ?')
    bindings.push(f.from)
  }
  if (f.to && /^\d{4}-\d{2}-\d{2}$/.test(f.to)) {
    conditions.push('entry_date <= ?')
    bindings.push(f.to)
  }
  if (f.q && f.q.trim()) {
    conditions.push('(item_name LIKE ? OR colour LIKE ? OR supplier LIKE ? OR notes LIKE ? OR created_by_username LIKE ? OR gauge_or_size LIKE ?)')
    const pat = '%' + f.q.trim() + '%'
    bindings.push(pat, pat, pat, pat, pat, pat)
  }
  return { where: conditions.length ? 'WHERE ' + conditions.join(' AND ') : '', bindings }
}
