'use client'

import { useCallback, useEffect, useState, type FormEvent } from 'react'
import type { SafeStaffUser } from '@/lib/staff/db'

interface Props {
  currentUser: SafeStaffUser
}

export default function UsersTab({ currentUser }: Props) {
  const [users, setUsers] = useState<SafeStaffUser[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  const [username, setUsername] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [role, setRole] = useState<'staff' | 'admin'>('staff')
  const [password, setPassword] = useState('')
  const [creating, setCreating] = useState(false)

  const [resetUserId, setResetUserId] = useState<string | null>(null)
  const [resetPassword, setResetPassword] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/staff/users/', { cache: 'no-store' })
      const json = (await res.json()) as { users?: SafeStaffUser[]; error?: string }
      if (!res.ok) {
        setError(json.error || 'Failed to load users')
      } else {
        setUsers(json.users || [])
      }
    } catch {
      setError('Network error loading users')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  async function handleCreate(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setSuccess(null)
    setCreating(true)
    try {
      const res = await fetch('/api/staff/users/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, displayName, role, password }),
      })
      const json = (await res.json()) as { user?: SafeStaffUser; error?: string }
      if (!res.ok) {
        setError(json.error || 'Could not create user')
        setCreating(false)
        return
      }
      setUsername('')
      setDisplayName('')
      setRole('staff')
      setPassword('')
      setCreating(false)
      setSuccess('Account created successfully.')
      load()
    } catch {
      setError('Network error')
      setCreating(false)
    }
  }

  async function handleToggleActive(u: SafeStaffUser) {
    setError(null)
    setSuccess(null)
    const res = await fetch('/api/staff/users/' + u.id + '/', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ active: !u.active }),
    })
    const json = (await res.json()) as { error?: string }
    if (!res.ok) {
      setError(json.error || 'Update failed')
      return
    }
    load()
  }

  async function handleResetPassword(id: string) {
    setError(null)
    setSuccess(null)
    if (resetPassword.length < 8) {
      setError('New password must be at least 8 characters')
      return
    }
    const res = await fetch('/api/staff/users/' + id + '/', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ newPassword: resetPassword }),
    })
    const json = (await res.json()) as { error?: string }
    if (!res.ok) {
      setError(json.error || 'Password reset failed')
      return
    }
    setResetUserId(null)
    setResetPassword('')
    setSuccess('Password updated.')
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}
      {success && (
        <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm text-emerald-800">
          {success}
        </div>
      )}

      <form
        onSubmit={handleCreate}
        className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 shadow-sm space-y-3"
      >
        <h2 className="text-sm font-bold uppercase tracking-wide text-slate-800 border-b border-slate-100 pb-2">
          Create Staff / Admin Account
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Username *</label>
            <input
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="e.g. folake"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Display Name *</label>
            <input
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="e.g. Folake"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Role</label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as 'staff' | 'admin')}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
            >
              <option value="staff">Staff</option>
              <option value="admin">Admin</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Initial Password (min 8 chars) *
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={creating}
            className="rounded-lg bg-[#004aad] hover:bg-[#003b8a] text-white font-semibold px-4 py-2 text-sm disabled:opacity-60"
          >
            {creating ? 'Creating…' : 'Create Account'}
          </button>
        </div>
      </form>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
        <table className="w-full text-sm border-collapse min-w-[640px]">
          <thead>
            <tr className="bg-slate-100 text-slate-700 text-xs uppercase">
              <th className="text-left p-3 border-b">Username</th>
              <th className="text-left p-3 border-b">Display Name</th>
              <th className="text-center p-3 border-b">Role</th>
              <th className="text-center p-3 border-b">Status</th>
              <th className="text-right p-3 border-b">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={5} className="p-6 text-center text-slate-500">
                  Loading accounts…
                </td>
              </tr>
            ) : (
              users.map((u) => (
                <tr key={u.id} className="hover:bg-slate-50">
                  <td className="p-3 font-semibold text-slate-900">{u.username}</td>
                  <td className="p-3 text-slate-700">{u.displayName}</td>
                  <td className="p-3 text-center">
                    <span
                      className={
                        'inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase ' +
                        (u.role === 'admin'
                          ? 'bg-blue-100 text-blue-800'
                          : 'bg-slate-100 text-slate-700')
                      }
                    >
                      {u.role}
                    </span>
                  </td>
                  <td className="p-3 text-center">
                    {u.active ? (
                      <span className="inline-block rounded-full bg-emerald-100 text-emerald-800 px-2.5 py-0.5 text-xs font-semibold">
                        Active
                      </span>
                    ) : (
                      <span className="inline-block rounded-full bg-red-100 text-red-800 px-2.5 py-0.5 text-xs font-semibold">
                        Disabled
                      </span>
                    )}
                  </td>
                  <td className="p-3 text-right space-x-2 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => {
                        setResetUserId(u.id)
                        setResetPassword('')
                      }}
                      className="rounded border border-slate-300 hover:bg-slate-100 text-xs font-medium px-2.5 py-1"
                    >
                      Reset Password
                    </button>
                    {u.id !== currentUser.id && (
                      <button
                        type="button"
                        onClick={() => handleToggleActive(u)}
                        className="rounded border border-slate-300 hover:bg-slate-100 text-xs font-medium px-2.5 py-1"
                      >
                        {u.active ? 'Deactivate' : 'Reactivate'}
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {resetUserId && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-5 shadow-xl max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain space-y-4">
            <h3 className="text-base font-bold text-slate-900">Reset User Password</h3>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                New Password (min 8 chars)
              </label>
              <input
                type="password"
                minLength={8}
                value={resetPassword}
                onChange={(e) => setResetPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetUserId(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleResetPassword(resetUserId)}
                className="rounded-lg bg-[#004aad] hover:bg-[#003b8a] text-white font-semibold px-4 py-2 text-sm"
              >
                Update Password
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
