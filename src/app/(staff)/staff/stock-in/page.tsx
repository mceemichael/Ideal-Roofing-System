import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/staff/auth'
import { getStaffDb } from '@/lib/staff/db'
import StockInBookkeepingApp from '@/components/staff/StockInBookkeepingApp'

export const dynamic = 'force-dynamic'

/** Staff stock-in bookkeeping log: available to every logged-in staff member. Shows no warehouse stock. */
export default async function StaffStockInPage() {
  const db = await getStaffDb()
  const countRow = await db.prepare('SELECT COUNT(*) AS cnt FROM users').first<{ cnt: number }>()
  if ((countRow?.cnt ?? 0) === 0) {
    redirect('/staff/setup/')
  }
  const user = await getCurrentUser(db)
  if (!user) {
    redirect('/staff/login/')
  }
  return <StockInBookkeepingApp initialUser={user} />
}
