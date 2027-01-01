'use client'

import { useEffect, useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { COMPANY } from '@/lib/staff/constants'

export default function StaffLoginPage() {
  const router = useRouter()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [checking, setChecking] = useState(true)

  useEffect(() => {
    let cancelled = false
    async function checkState() {
      try {
        const [setupRes, meRes] = await Promise.all([
          fetch('/api/staff/setup/', { cache: 'no-store' }),
          fetch('/api/staff/auth/me/', { cache: 'no-store' }),
        ])
        if (cancelled) return
        if (setupRes.ok) {
          const setupJson = (await setupRes.json()) as { needsSetup?: boolean }
          if (setupJson.needsSetup) {
            router.replace('/staff/setup/')
            return
          }
        }
        if (meRes.ok) {
          router.replace('/staff/')
          return
        }
      } catch {
        // Stay on login page
      } finally {
        if (!cancelled) setChecking(false)
      }
    }
    checkState()
    return () => {
      cancelled = true
    }
  }, [router])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setLoading(true)
    try {
      const res = await fetch('/api/staff/auth/login/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      })
      const json = (await res.json()) as { ok?: boolean; error?: string }
      if (!res.ok) {
        setError(json.error || 'Sign in failed')
        setLoading(false)
        return
      }
      router.replace('/staff/')
      router.refresh()
    } catch {
      setError('Network error — please try again')
      setLoading(false)
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center bg-slate-100 p-4">
      <div className="w-full max-w-md bg-white rounded-xl shadow-md border border-slate-200 p-6 sm:p-8">
        <div className="flex flex-col items-center text-center mb-6">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={COMPANY.logoPath}
            alt="Ideal Roofing System"
            className="h-14 w-auto mb-3 rounded"
          />
          <h1 className="text-xl font-bold text-slate-900">Staff Invoice Portal</h1>
          <p className="text-sm text-slate-500 mt-1">Ideal Roofing System — Internal Use Only</p>
        </div>

        {checking ? (
          <p className="text-center text-sm text-slate-500 py-6">Checking portal status…</p>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-700">
                {error}
              </div>
            )}

            <div>
              <label htmlFor="username" className="block text-sm font-medium text-slate-700 mb-1">
                Username
              </label>
              <input
                id="username"
                type="text"
                autoComplete="username"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. folake, jennifer, admin"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
              />
            </div>

            <div>
              <label htmlFor="password" className="block text-sm font-medium text-slate-700 mb-1">
                Password
              </label>
              <input
                id="password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-[#004aad] hover:bg-[#003b8a] text-white font-semibold py-2.5 text-sm transition disabled:opacity-60"
            >
              {loading ? 'Signing in…' : 'Sign In'}
            </button>
          </form>
        )}
      </div>
    </main>
  )
}
