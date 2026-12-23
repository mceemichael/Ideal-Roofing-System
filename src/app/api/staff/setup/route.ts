import { NextRequest } from 'next/server'
import { hashPassword, timingSafeEqualString } from '@/lib/staff/crypto'
import { getSetupToken, getStaffDb } from '@/lib/staff/db'
import { attachSessionCookie, createSession, staffJson } from '@/lib/staff/auth'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const db = await getStaffDb()
    const row = await db.prepare('SELECT COUNT(*) AS cnt FROM users').first<{ cnt: number }>()
    const needsSetup = (row?.cnt ?? 0) === 0
    const setupToken = await getSetupToken()
    return staffJson({ needsSetup, requiresToken: Boolean(setupToken) })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Database unavailable'
    return staffJson({ error: message }, 503)
  }
}

export async function POST(req: NextRequest) {
  try {
    const db = await getStaffDb()
    const countRow = await db.prepare('SELECT COUNT(*) AS cnt FROM users').first<{ cnt: number }>()
    if ((countRow?.cnt ?? 0) > 0) {
      return staffJson({ error: 'Initial setup has already been completed' }, 409)
    }

    const body = (await req.json()) as {
      setupToken?: string
      adminUsername?: string
      adminDisplayName?: string
      adminPassword?: string
      staffAccounts?: Array<{ username: string; displayName: string; password: string }>
    }

    const expectedToken = await getSetupToken()
    if (expectedToken) {
      if (!body.setupToken || !timingSafeEqualString(body.setupToken.trim(), expectedToken.trim())) {
        return staffJson({ error: 'Invalid setup token' }, 403)
      }
    }

    const adminUsername = (body.adminUsername || 'admin').trim().toLowerCase()
    const adminDisplayName = (body.adminDisplayName || 'Chibuzo (Admin)').trim()
    const adminPassword = body.adminPassword || ''

    if (!/^[a-z0-9._-]{3,32}$/.test(adminUsername)) {
      return staffJson({ error: 'Admin username must be 3–32 characters (letters, numbers, . _ -)' }, 400)
    }
    if (!adminDisplayName) {
      return staffJson({ error: 'Admin display name is required' }, 400)
    }
    if (adminPassword.length < 8) {
      return staffJson({ error: 'Admin password must be at least 8 characters' }, 400)
    }

    const adminId = crypto.randomUUID()
    const { hashHex, saltHex } = await hashPassword(adminPassword)

    await db
      .prepare(
        `INSERT INTO users (id, username, display_name, role, password_hash, password_salt, active)
         VALUES (?, ?, ?, 'admin', ?, ?, 1)`
      )
      .bind(adminId, adminUsername, adminDisplayName, hashHex, saltHex)
      .run()

    const createdStaff: string[] = []
    if (Array.isArray(body.staffAccounts)) {
      for (const acc of body.staffAccounts) {
        const u = (acc.username || '').trim().toLowerCase()
        const dn = (acc.displayName || '').trim()
        const pw = acc.password || ''
        if (!u || !pw) continue
        if (!/^[a-z0-9._-]{3,32}$/.test(u) || u === adminUsername) continue
        if (pw.length < 8) {
          return staffJson({ error: `Password for "${u}" must be at least 8 characters` }, 400)
        }
        const hashed = await hashPassword(pw)
        await db
          .prepare(
            `INSERT OR IGNORE INTO users (id, username, display_name, role, password_hash, password_salt, active)
             VALUES (?, ?, ?, 'staff', ?, ?, 1)`
          )
          .bind(crypto.randomUUID(), u, dn || u, hashed.hashHex, hashed.saltHex)
          .run()
        createdStaff.push(u)
      }
    }

    const rawToken = await createSession(db, adminId)
    const res = staffJson({
      ok: true,
      user: {
        id: adminId,
        username: adminUsername,
        displayName: adminDisplayName,
        role: 'admin',
        active: true,
      },
      createdStaff,
    })
    return attachSessionCookie(res, rawToken)
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Setup failed'
    return staffJson({ error: message }, 500)
  }
}
