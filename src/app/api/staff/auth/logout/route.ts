import { clearSessionCookie, deleteSessionByCookie, staffJson } from '@/lib/staff/auth'
import { getStaffDb } from '@/lib/staff/db'

export const dynamic = 'force-dynamic'

export async function POST() {
  try {
    const db = await getStaffDb()
    await deleteSessionByCookie(db)
  } catch {
    // Always clear cookie even if DB is unreachable
  }
  const res = staffJson({ ok: true })
  return clearSessionCookie(res)
}
