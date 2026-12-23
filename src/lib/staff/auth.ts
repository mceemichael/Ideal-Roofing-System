import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { generateSessionToken, sha256Hex } from './crypto'
import { getStaffDb, toSafeUser, type SafeStaffUser, type StaffUserRow } from './db'

export const SESSION_COOKIE_NAME = 'irs_staff_session'
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7 // 7 days

export function staffJson(data: unknown, status: number = 200): NextResponse {
  const res = NextResponse.json(data, { status })
  res.headers.set('Cache-Control', 'private, no-store')
  res.headers.set('X-Robots-Tag', 'noindex, nofollow')
  return res
}

export function attachSessionCookie(res: NextResponse, rawToken: string): NextResponse {
  res.cookies.set(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  })
  return res
}

export function clearSessionCookie(res: NextResponse): NextResponse {
  res.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  })
  return res
}

export async function createSession(db: D1Database, userId: string): Promise<string> {
  const rawToken = generateSessionToken()
  const tokenHash = await sha256Hex(rawToken)
  const sessionId = crypto.randomUUID()
  const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000).toISOString()

  await db
    .prepare('INSERT INTO sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)')
    .bind(sessionId, userId, tokenHash, expiresAt)
    .run()

  // Opportunistic cleanup of expired sessions for this user
  await db
    .prepare("DELETE FROM sessions WHERE user_id = ? AND expires_at < datetime('now')")
    .bind(userId)
    .run()
    .catch(() => {})

  return rawToken
}

export async function deleteSessionByCookie(db: D1Database): Promise<void> {
  const cookieStore = await cookies()
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value
  if (!rawToken) return
  const tokenHash = await sha256Hex(rawToken)
  await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run()
}

export async function getCurrentUser(db?: D1Database): Promise<SafeStaffUser | null> {
  const cookieStore = await cookies()
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value
  if (!rawToken) return null

  const database = db ?? (await getStaffDb())
  const tokenHash = await sha256Hex(rawToken)

  const row = await database
    .prepare(
      `SELECT u.id, u.username, u.display_name, u.role, u.password_hash, u.password_salt, u.active, u.created_at, u.updated_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ? AND u.active = 1
       LIMIT 1`
    )
    .bind(tokenHash, new Date().toISOString())
    .first<StaffUserRow>()

  if (!row) return null
  return toSafeUser(row)
}

export async function requireStaffAuth(): Promise<
  { db: D1Database; user: SafeStaffUser; errorResponse: null } | { db: null; user: null; errorResponse: NextResponse }
> {
  try {
    const db = await getStaffDb()
    const user = await getCurrentUser(db)
    if (!user) {
      return { db: null, user: null, errorResponse: staffJson({ error: 'Authentication required' }, 401) }
    }
    return { db, user, errorResponse: null }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Database unavailable'
    return { db: null, user: null, errorResponse: staffJson({ error: message }, 503) }
  }
}

export async function requireAdminAuth(): Promise<
  { db: D1Database; user: SafeStaffUser; errorResponse: null } | { db: null; user: null; errorResponse: NextResponse }
> {
  const auth = await requireStaffAuth()
  if (auth.errorResponse) return auth
  if (auth.user.role !== 'admin') {
    return { db: null, user: null, errorResponse: staffJson({ error: 'Admin access required' }, 403) }
  }
  return auth
}
