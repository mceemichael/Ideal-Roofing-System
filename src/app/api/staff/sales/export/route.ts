import { NextRequest, NextResponse } from 'next/server'
import { requireStaffAuth, staffJson } from '@/lib/staff/auth'
import {
  SALES_CATEGORIES,
  SALES_CATEGORY_LABELS,
  SALES_EXPORT_COLUMNS,
  csvCell,
  isoToBookDate,
  isSalesCategory,
} from '@/lib/staff/sales'
import type { SalesRecordRow } from '@/lib/staff/sales-records'

export const dynamic = 'force-dynamic'

/**
 * CSV export with the exact sales_book.xlsx column headers.
 * ?category=stone|aluminium|gutter|aluzinc exports that sheet's columns; otherwise all categories,
 * grouped Stone, Aluminium, Gutter, each block starting with its header row.
 */
export async function GET(req: NextRequest) {
  const auth = await requireStaffAuth()
  if (auth.errorResponse) return auth.errorResponse

  const sp = req.nextUrl.searchParams
  const category = (sp.get('category') || '').trim()
  const includeVoided = sp.get('includeVoided') === '1'
  const from = (sp.get('from') || '').trim()
  const to = (sp.get('to') || '').trim()

  const cats = isSalesCategory(category) ? [category] : SALES_CATEGORIES
  const lines: string[] = []

  for (const cat of cats) {
    const conditions = ['category = ?']
    const bindings: (string | number)[] = [cat]
    if (!includeVoided) conditions.push('is_voided = 0')
    if (from) {
      conditions.push('sale_date >= ?')
      bindings.push(from)
    }
    if (to) {
      conditions.push('sale_date <= ?')
      bindings.push(to)
    }
    const { results } = await auth.db
      .prepare(
        `SELECT * FROM sales_records WHERE ${conditions.join(' AND ')}
         ORDER BY sale_date ASC, created_at ASC, import_source ASC`
      )
      .bind(...bindings)
      .all<SalesRecordRow>()

    const cols = SALES_EXPORT_COLUMNS[cat]
    if (cats.length > 1) lines.push(csvCell(SALES_CATEGORY_LABELS[cat]))
    lines.push(cols.map((c) => csvCell(c.header)).join(','))
    for (const row of results) {
      const rec = row as unknown as Record<string, unknown>
      lines.push(
        cols
          .map((c) => {
            const v = rec[c.field]
            if (c.field === 'sale_date') return csvCell(isoToBookDate(v as string | null))
            return csvCell(v)
          })
          .join(',')
      )
    }
    if (cats.length > 1) lines.push('')
  }

  const stamp = new Date(Date.now() + 3600_000).toISOString().slice(0, 10)
  const name = `ideal-roofing-sales-${isSalesCategory(category) ? category : 'all'}-${stamp}.csv`
  // BOM so Excel opens UTF-8 (₦, names) correctly
  return new NextResponse('\uFEFF' + lines.join('\r\n') + '\r\n', {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${name}"`,
      'Cache-Control': 'private, no-store',
      'X-Robots-Tag': 'noindex, nofollow',
    },
  })
}
