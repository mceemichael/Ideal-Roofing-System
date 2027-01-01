import { requireStaffAuth, staffJson } from '@/lib/staff/auth'
import type { CategoryRow } from '@/lib/staff/db'

export const dynamic = 'force-dynamic'

export async function GET() {
  const auth = await requireStaffAuth()
  if (auth.errorResponse) return auth.errorResponse

  const { results } = await auth.db
    .prepare('SELECT * FROM categories ORDER BY CASE key WHEN "stone-coated" THEN 1 WHEN "aluminium" THEN 2 WHEN "water-collector" THEN 3 WHEN "roof-paint" THEN 4 WHEN "alu-zinc" THEN 5 ELSE 6 END')
    .all<CategoryRow>()

  return staffJson({ categories: results })
}
