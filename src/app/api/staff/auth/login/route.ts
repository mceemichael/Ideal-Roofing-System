import { NextRequest } from 'next/server'
import { verifyPassword } from '@/lib/staff/crypto'
import { getStaffDb, toSafeUser, type StaffUserRow } from '@/lib/staff/db'
import { attachSessionCookie, createSession, staffJson } from '@/lib/staff/auth'

export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { username?: string; password?: string }
    const username = (body.username || '').trim().toLowerCase()
    const password = body.password || ''

    if (!username || !password) {
      return staffJson({ error: 'Username and password are required' }, 400)
    }

    const db = await getStaffDb()
    const row = await db
      .prepare('SELECT * FROM users WHERE username = ? LIMIT 1')
      .bind(username)
      .first<StaffUserRow>()

    if (!row || row.active !== 1) {
      return staffJson({ error: 'Invalid username or password' }, 401)
    }

    const ok = await verifyPassword(password, row.password_hash, row.password_salt)
    if (!ok) {
      return staffJson({ error: 'Invalid username or password' }, 401)
    }

    const rawToken = await createSession(db, row.id)
    const res = staffJson({ ok: true, user: toSafeUser(row) })
    return attachSessionCookie(res, rawToken)
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Login failed'
    return staffJson({ error: message }, 500)
  }
}
