import { NextRequest } from 'next/server'
import { requireStaffAuth, staffJson } from '@/lib/staff/auth'
import { hashPassword, verifyPassword } from '@/lib/staff/crypto'
import type { StaffUserRow } from '@/lib/staff/db'

export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  const auth = await requireStaffAuth()
  if (auth.errorResponse) return auth.errorResponse

  try {
    const body = (await req.json()) as { currentPassword?: string; newPassword?: string }
    const currentPassword = body.currentPassword || ''
    const newPassword = body.newPassword || ''

    if (!currentPassword || newPassword.length < 8) {
      return staffJson({ error: 'Current password and a new password (min 8 chars) are required' }, 400)
    }

    const row = await auth.db
      .prepare('SELECT * FROM users WHERE id = ? LIMIT 1')
      .bind(auth.user.id)
      .first<StaffUserRow>()

    if (!row) {
      return staffJson({ error: 'Account not found' }, 404)
    }

    const valid = await verifyPassword(currentPassword, row.password_hash, row.password_salt)
    if (!valid) {
      return staffJson({ error: 'Current password is incorrect' }, 400)
    }

    const { hashHex, saltHex } = await hashPassword(newPassword)
    await auth.db
      .prepare("UPDATE users SET password_hash = ?, password_salt = ?, updated_at = datetime('now') WHERE id = ?")
      .bind(hashHex, saltHex, auth.user.id)
      .run()

    return staffJson({ ok: true })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to change password'
    return staffJson({ error: message }, 500)
  }
}
