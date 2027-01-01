import { NextRequest } from 'next/server'
import { requireAdminAuth, staffJson } from '@/lib/staff/auth'
import { hashPassword } from '@/lib/staff/crypto'
import { toSafeUser, type StaffUserRow } from '@/lib/staff/db'

export const dynamic = 'force-dynamic'

export async function GET() {
  const auth = await requireAdminAuth()
  if (auth.errorResponse) return auth.errorResponse

  const { results } = await auth.db
    .prepare('SELECT * FROM users ORDER BY role ASC, username ASC')
    .all<StaffUserRow>()

  return staffJson({ users: results.map(toSafeUser) })
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminAuth()
  if (auth.errorResponse) return auth.errorResponse

  try {
    const body = (await req.json()) as {
      username?: string
      displayName?: string
      role?: 'admin' | 'staff'
      password?: string
    }

    const username = (body.username || '').trim().toLowerCase()
    const displayName = (body.displayName || '').trim()
    const role = body.role === 'admin' ? 'admin' : 'staff'
    const password = body.password || ''

    if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
      return staffJson({ error: 'Username must be 3–32 characters (letters, numbers, . _ -)' }, 400)
    }
    if (!displayName) {
      return staffJson({ error: 'Display name is required' }, 400)
    }
    if (password.length < 8) {
      return staffJson({ error: 'Password must be at least 8 characters' }, 400)
    }

    const exists = await auth.db
      .prepare('SELECT id FROM users WHERE username = ? LIMIT 1')
      .bind(username)
      .first<{ id: string }>()
    if (exists) {
      return staffJson({ error: `Username "${username}" already exists` }, 409)
    }

    const id = crypto.randomUUID()
    const { hashHex, saltHex } = await hashPassword(password)

    await auth.db
      .prepare(
        `INSERT INTO users (id, username, display_name, role, password_hash, password_salt, active)
         VALUES (?, ?, ?, ?, ?, ?, 1)`
      )
      .bind(id, username, displayName, role, hashHex, saltHex)
      .run()

    const created = await auth.db
      .prepare('SELECT * FROM users WHERE id = ?')
      .bind(id)
      .first<StaffUserRow>()

    return staffJson({ user: created ? toSafeUser(created) : null }, 201)
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to create user'
    return staffJson({ error: message }, 500)
  }
}
