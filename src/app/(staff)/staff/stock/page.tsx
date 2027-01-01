import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/staff/auth'
import { getStaffDb } from '@/lib/staff/db'
import StockApp from '@/components/staff/StockApp'

export const dynamic = 'force-dynamic'

/** ADMIN-ONLY stock book. Non-admin staff are sent back to the portal home and never receive stock data. */
export default async function StaffStockPage() {
  const db = await getStaffDb()
  const countRow = await db.prepare('SELECT COUNT(*) AS cnt FROM users').first<{ cnt: number }>()
  if ((countRow?.cnt ?? 0) === 0) {
    redirect('/staff/setup/')
  }

  const user = await getCurrentUser(db)
  if (!user) {
    redirect('/staff/login/')
  }
  if (user.role !== 'admin') {
    redirect('/staff/')
  }

  return <StockApp initialUser={user} />
}
