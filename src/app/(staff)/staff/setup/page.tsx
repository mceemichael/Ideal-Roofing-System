'use client'

import { useEffect, useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { COMPANY } from '@/lib/staff/constants'

export default function StaffSetupPage() {
  const router = useRouter()
  const [checking, setChecking] = useState(true)
  const [requiresToken, setRequiresToken] = useState(false)
  const [setupToken, setSetupToken] = useState('')
  const [adminUsername, setAdminUsername] = useState('admin')
  const [adminDisplayName, setAdminDisplayName] = useState('Chibuzo')
  const [adminPassword, setAdminPassword] = useState('')
  const [adminConfirm, setAdminConfirm] = useState('')
  const [folakePassword, setFolakePassword] = useState('')
  const [jenniferPassword, setJenniferPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    let cancelled = false
    async function check() {
      try {
        const res = await fetch('/api/staff/setup/', { cache: 'no-store' })
        const json = (await res.json()) as {
          needsSetup?: boolean
          requiresToken?: boolean
          error?: string
        }
        if (cancelled) return
        if (!res.ok) {
          setError(json.error || 'Database is not ready yet')
          setChecking(false)
          return
        }
        if (!json.needsSetup) {
          router.replace('/staff/login/')
          return
        }
        setRequiresToken(Boolean(json.requiresToken))
      } catch {
        if (!cancelled) setError('Could not reach setup endpoint')
      } finally {
        if (!cancelled) setChecking(false)
      }
    }
    check()
    return () => {
      cancelled = true
    }
  }, [router])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (adminPassword.length < 8) {
      setError('Admin password must be at least 8 characters')
      return
    }
    if (adminPassword !== adminConfirm) {
      setError('Admin passwords do not match')
      return
    }

    const staffAccounts: Array<{ username: string; displayName: string; password: string }> = []
    if (folakePassword.trim()) {
      if (folakePassword.length < 8) {
        setError('Folake password must be at least 8 characters (or leave blank to add later)')
        return
      }
      staffAccounts.push({ username: 'folake', displayName: 'Folake', password: folakePassword })
    }
    if (jenniferPassword.trim()) {
      if (jenniferPassword.length < 8) {
        setError('Jennifer password must be at least 8 characters (or leave blank to add later)')
        return
      }
      staffAccounts.push({ username: 'jennifer', displayName: 'Jennifer', password: jenniferPassword })
    }

    setSubmitting(true)
    try {
      const res = await fetch('/api/staff/setup/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          setupToken: requiresToken ? setupToken : undefined,
          adminUsername,
          adminDisplayName,
          adminPassword,
          staffAccounts,
        }),
      })
      const json = (await res.json()) as { ok?: boolean; error?: string }
      if (!res.ok) {
        setError(json.error || 'Setup failed')
        setSubmitting(false)
        return
      }
      router.replace('/staff/')
      router.refresh()
    } catch {
      setError('Network error — please try again')
      setSubmitting(false)
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center bg-slate-100 p-4">
      <div className="w-full max-w-lg bg-white rounded-xl shadow-md border border-slate-200 p-6 sm:p-8">
        <div className="flex flex-col items-center text-center mb-6">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={COMPANY.logoPath}
            alt="Ideal Roofing System"
            className="h-14 w-auto mb-3 rounded"
          />
          <div className="text-sm font-bold tracking-wide text-[#004aad] mb-1">IDEAL ROOFING SYSTEM</div>
          <h1 className="text-xl font-bold text-slate-900">First-Time Portal Setup</h1>
          <p className="text-sm text-slate-500 mt-1">
            Create your Admin account. Once created, this setup page locks permanently.
          </p>
        </div>

        {checking ? (
          <p className="text-center text-sm text-slate-500 py-6">Checking setup status…</p>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-700">
                {error}
              </div>
            )}

            {requiresToken && (
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Setup Token
                </label>
                <input
                  type="password"
                  required
                  value={setupToken}
                  onChange={(e) => setSetupToken(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Admin Username
                </label>
                <input
                  type="text"
                  required
                  value={adminUsername}
                  onChange={(e) => setAdminUsername(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Admin Display Name
                </label>
                <input
                  type="text"
                  required
                  value={adminDisplayName}
                  onChange={(e) => setAdminDisplayName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Admin Password (min 8 chars)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Confirm Password
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={adminConfirm}
                  onChange={(e) => setAdminConfirm(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="border-t border-slate-200 pt-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">
                Optional: Pre-create Staff Accounts Now (or add later in Users tab)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Folake Password (username: folake)
                  </label>
                  <input
                    type="password"
                    placeholder="Leave blank to skip"
                    value={folakePassword}
                    onChange={(e) => setFolakePassword(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Jennifer Password (username: jennifer)
                  </label>
                  <input
                    type="password"
                    placeholder="Leave blank to skip"
                    value={jenniferPassword}
                    onChange={(e) => setJenniferPassword(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-lg bg-[#004aad] hover:bg-[#003b8a] text-white font-semibold py-2.5 text-sm transition disabled:opacity-60"
            >
              {submitting ? 'Completing Setup…' : 'Complete Setup & Sign In'}
            </button>
          </form>
        )}
      </div>
    </main>
  )
}
