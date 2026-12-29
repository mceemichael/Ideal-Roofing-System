import { NextRequest, NextResponse } from 'next/server'
import { requireAdminAuth, staffJson } from '@/lib/staff/auth'
import { csvCell } from '@/lib/staff/stock'
import { loadStockBook } from '@/lib/staff/stock-db'

export const dynamic = 'force-dynamic'

type Col = { header: string; field: string }
const EXPORTS: Record<string, Col[]> = {
  'stone-inventory': [
    ['SKU', 'sku'], ['Product', 'product'], ['Colour', 'colour'], ['Grade', 'grade'], ['Unit', 'unit'],
    ['Opening', 'opening_qty'], ['Reorder', 'reorder_level'], ['Selling', 'selling_price'], ['Received', 'received'],
    ['Sold', 'sold'], ['Current', 'current'], ['Status', 'status'], ['Notes', 'notes'], ['Cost', 'cost_price'],
    ['Stock cost', 'stock_cost'], ['Stock at selling', 'stock_at_selling'], ['Count date', 'count_date'],
  ].map(([header, field]) => ({ header, field })),
  'gutter-inventory': [
    ['SKU', 'sku'], ['Item', 'item'], ['Tracks colour', 'tracks_colour'], ['Unit', 'unit'],
    ['Opening Black', 'opening_black'], ['Opening White', 'opening_white'], ['Reorder', 'reorder_level'],
    ['Cost', 'cost_price'], ['Selling', 'selling_price'], ['Received Black', 'received_black'], ['Received White', 'received_white'],
    ['Sold Black', 'sold_black'], ['Sold White', 'sold_white'], ['Current Black', 'current_black'], ['Current White', 'current_white'],
    ['Current Total', 'current_total'], ['Status', 'status_detail'], ['Notes', 'notes'], ['Stock cost', 'stock_cost'], ['Count date', 'count_date'],
  ].map(([header, field]) => ({ header, field })),
  'aluzinc-inventory': [
    ['SKU', 'sku'], ['Product', 'product'], ['Colour', 'colour'], ['Gauge', 'grade'], ['Unit', 'unit'],
    ['Opening', 'opening_qty'], ['Reorder', 'reorder_level'], ['Cost', 'cost_price'], ['Selling', 'selling_price'], ['Received', 'received'],
    ['Sold', 'sold'], ['Current', 'current'], ['Status', 'status'], ['Notes', 'notes'],
    ['Stock cost', 'stock_cost'], ['Stock at selling', 'stock_at_selling'], ['Count date', 'count_date'],
  ].map(([header, field]) => ({ header, field })),
  'stone-in': [
    ['Date', 'entry_date'], ['Supplier', 'supplier'], ['Product', 'product'], ['Colour', 'colour'], ['Grade', 'grade'],
    ['Qty', 'qty'], ['Unit cost', 'unit_cost'], ['Line total', 'line_total'], ['Notes', 'notes'], ['Voided', 'is_voided'], ['Void reason', 'void_reason'],
  ].map(([header, field]) => ({ header, field })),
  'aluzinc-in': [
    ['Date', 'entry_date'], ['Supplier', 'supplier'], ['Product', 'product'], ['Colour', 'colour'], ['Gauge', 'grade'],
    ['Qty', 'qty'], ['Unit cost', 'unit_cost'], ['Line total', 'line_total'], ['Notes', 'notes'], ['Voided', 'is_voided'], ['Void reason', 'void_reason'],
  ].map(([header, field]) => ({ header, field })),
  'gutter-in': [
    ['Date', 'entry_date'], ['Supplier', 'supplier'], ['Item', 'item'], ['Colour', 'colour'],
    ['Qty', 'qty'], ['Unit cost', 'unit_cost'], ['Line total', 'line_total'], ['Notes', 'notes'], ['Voided', 'is_voided'], ['Void reason', 'void_reason'],
  ].map(([header, field]) => ({ header, field })),
}

/** ADMIN-ONLY CSV export: ?type=stone-inventory|gutter-inventory|aluzinc-inventory|stone-in|gutter-in|aluzinc-in */
export async function GET(req: NextRequest) {
  const auth = await requireAdminAuth()
  if (auth.errorResponse) return auth.errorResponse
  const type = (req.nextUrl.searchParams.get('type') || 'stone-inventory').trim()
  const cols = EXPORTS[type]
  if (!cols) return staffJson({ error: 'Unknown export type' }, 400)
  const data = await loadStockBook(auth.db)
  const rows: unknown[] =
    type === 'stone-inventory' ? data.stoneInventory
    : type === 'gutter-inventory' ? data.gutterInventory
    : type === 'aluzinc-inventory' ? data.aluzincInventory
    : type === 'stone-in' ? data.stoneIn
    : type === 'aluzinc-in' ? data.aluzincIn
    : data.gutterIn
  const lines = [cols.map((c) => csvCell(c.header)).join(',')]
  for (const row of rows as Record<string, unknown>[]) {
    lines.push(
      cols
        .map((c) => {
          const v = row[c.field]
          if (c.field === 'tracks_colour') return csvCell(Number(v) === 1 ? 'Yes' : 'No')
          if (c.field === 'is_voided') return csvCell(Number(v) === 1 ? 'Yes' : '')
          return csvCell(v)
        })
        .join(',')
    )
  }
  const stamp = new Date(Date.now() + 3600_000).toISOString().slice(0, 10)
  return new NextResponse('\uFEFF' + lines.join('\r\n') + '\r\n', {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="ideal-roofing-${type}-${stamp}.csv"`,
      'Cache-Control': 'private, no-store',
      'X-Robots-Tag': 'noindex, nofollow',
    },
  })
}
