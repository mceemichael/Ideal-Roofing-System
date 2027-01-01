import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/staff/auth'
import { getStaffDb } from '@/lib/staff/db'
import StaffPortalApp from '@/components/staff/StaffPortalApp'

export const dynamic = 'force-dynamic'

export default async function StaffDashboardPage() {
  const db = await getStaffDb()
  const countRow = await db.prepare('SELECT COUNT(*) AS cnt FROM users').first<{ cnt: number }>()
  if ((countRow?.cnt ?? 0) === 0) {
    redirect('/staff/setup/')
  }

  const user = await getCurrentUser(db)
  if (!user) {
    redirect('/staff/login/')
  }

  return <StaffPortalApp initialUser={user} />
}
