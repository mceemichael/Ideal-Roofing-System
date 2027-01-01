import { NextRequest } from 'next/server'
import { requireAdminAuth, staffJson } from '@/lib/staff/auth'
import { hashPassword } from '@/lib/staff/crypto'
import { toSafeUser, type StaffUserRow } from '@/lib/staff/db'

export const dynamic = 'force-dynamic'

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminAuth()
  if (auth.errorResponse) return auth.errorResponse

  const { id } = await context.params

  try {
    const existing = await auth.db
      .prepare('SELECT * FROM users WHERE id = ? LIMIT 1')
      .bind(id)
      .first<StaffUserRow>()

    if (!existing) {
      return staffJson({ error: 'User not found' }, 404)
    }

    const body = (await req.json()) as {
      displayName?: string
      role?: 'admin' | 'staff'
      active?: boolean
      newPassword?: string
    }

    const displayName =
      body.displayName !== undefined ? body.displayName.trim() : existing.display_name
    const role =
      body.role !== undefined ? (body.role === 'admin' ? 'admin' : 'staff') : existing.role
    const active = body.active !== undefined ? (body.active ? 1 : 0) : existing.active

    // Prevent admin from accidentally locking themselves out
    if (existing.id === auth.user.id && (active === 0 || role !== 'admin')) {
      return staffJson({ error: 'You cannot deactivate or demote your own admin account' }, 400)
    }
    if (!displayName) {
      return staffJson({ error: 'Display name cannot be empty' }, 400)
    }

    let passwordHash = existing.password_hash
    let passwordSalt = existing.password_salt
    if (body.newPassword && body.newPassword.length > 0) {
      if (body.newPassword.length < 8) {
        return staffJson({ error: 'New password must be at least 8 characters' }, 400)
      }
      const hashed = await hashPassword(body.newPassword)
      passwordHash = hashed.hashHex
      passwordSalt = hashed.saltHex
    }

    await auth.db
      .prepare(
        `UPDATE users
         SET display_name = ?, role = ?, active = ?, password_hash = ?, password_salt = ?, updated_at = datetime('now')
         WHERE id = ?`
      )
      .bind(displayName, role, active, passwordHash, passwordSalt, id)
      .run()

    // If deactivated, revoke active sessions immediately
    if (active === 0) {
      await auth.db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(id).run()
    }

    const updated = await auth.db
      .prepare('SELECT * FROM users WHERE id = ?')
      .bind(id)
      .first<StaffUserRow>()

    return staffJson({ user: updated ? toSafeUser(updated) : null })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to update user'
    return staffJson({ error: message }, 500)
  }
}
