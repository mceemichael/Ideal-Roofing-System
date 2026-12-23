'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { formatDisplayDate, formatNaira } from '@/lib/staff/constants'
import type { CategoryRow, InvoiceRow, SafeStaffUser } from '@/lib/staff/db'

type InvoiceWithCat = InvoiceRow & { category_label?: string }

interface Props {
  user: SafeStaffUser
  categories: CategoryRow[]
  refreshKey: number
}

export default function InvoiceHistoryTab({ user, categories, refreshKey }: Props) {
  const [invoices, setInvoices] = useState<InvoiceWithCat[]>([])
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')
  const [category, setCategory] = useState('')
  const [status, setStatus] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [voidingId, setVoidingId] = useState<string | null>(null)
  const [voidReason, setVoidReason] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const sp = new URLSearchParams()
      if (q.trim()) sp.set('q', q.trim())
      if (category) sp.set('category', category)
      if (status) sp.set('status', status)
      const res = await fetch('/api/staff/invoices/?' + sp.toString(), { cache: 'no-store' })
      const json = (await res.json()) as { invoices?: InvoiceWithCat[]; error?: string }
      if (!res.ok) {
        setError(json.error || 'Failed to load invoices')
      } else {
        setInvoices(json.invoices || [])
      }
    } catch {
      setError('Network error loading invoices')
    } finally {
      setLoading(false)
    }
  }, [q, category, status])

  useEffect(() => {
    load()
  }, [load, refreshKey])

  async function handleVoid(id: string) {
    if (!voidReason.trim()) return
    const res = await fetch('/api/staff/invoices/' + id + '/void/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: voidReason.trim() }),
    })
    const json = (await res.json()) as { ok?: boolean; error?: string }
    if (!res.ok) {
      setError(json.error || 'Could not void invoice')
      return
    }
    setVoidingId(null)
    setVoidReason('')
    load()
  }

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex flex-wrap gap-3 items-end">
        <div className="flex-1 min-w-[200px]">
          <label className="block text-xs font-medium text-slate-600 mb-1">
            Search (Invoice #, Customer, Location, Phone)
          </label>
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="e.g. 38001 or Adewale"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Category</label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
          >
            <option value="">All Categories</option>
            {categories.map((c) => (
              <option key={c.key} value={c.key}>
                {c.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Status</label>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
          >
            <option value="">All</option>
            <option value="active">Active</option>
            <option value="void">Voided</option>
          </select>
        </div>
        <button
          type="button"
          onClick={load}
          className="rounded-lg border border-slate-300 hover:bg-slate-50 px-4 py-2 text-sm font-medium"
        >
          Refresh
        </button>
      </div>

      {error && (
        <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
        <table className="w-full text-sm border-collapse min-w-[760px]">
          <thead>
            <tr className="bg-slate-100 text-slate-700 text-xs uppercase">
              <th className="text-left p-3 border-b">Invoice #</th>
              <th className="text-left p-3 border-b">Date</th>
              <th className="text-left p-3 border-b">Category</th>
              <th className="text-left p-3 border-b">Customer</th>
              <th className="text-left p-3 border-b">Prepared By</th>
              <th className="text-right p-3 border-b">Total</th>
              <th className="text-center p-3 border-b">Status</th>
              <th className="text-right p-3 border-b">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={8} className="p-6 text-center text-slate-500">
                  Loading invoices…
                </td>
              </tr>
            ) : invoices.length === 0 ? (
              <tr>
                <td colSpan={8} className="p-6 text-center text-slate-500">
                  No invoices match your filter yet.
                </td>
              </tr>
            ) : (
              invoices.map((inv) => (
                <tr key={inv.id} className="hover:bg-slate-50">
                  <td className="p-3 font-bold tabular-nums text-slate-900">
                    #{inv.invoice_number}
                  </td>
                  <td className="p-3 text-slate-700">{formatDisplayDate(inv.issue_date)}</td>
                  <td className="p-3 text-slate-700">{inv.category_label || inv.category_key}</td>
                  <td className="p-3">
                    <div className="font-medium text-slate-900">{inv.customer_name}</div>
                    {(inv.customer_location || inv.customer_state) && (
                      <div className="text-xs text-slate-500">
                        {[inv.customer_location, inv.customer_state].filter(Boolean).join(', ')}
                      </div>
                    )}
                  </td>
                  <td className="p-3 text-slate-700">{inv.prepared_by}</td>
                  <td className="p-3 text-right font-semibold tabular-nums">
                    {formatNaira(inv.total_cost)}
                  </td>
                  <td className="p-3 text-center">
                    {inv.status === 'active' ? (
                      <span className="inline-block rounded-full bg-emerald-100 text-emerald-800 px-2.5 py-0.5 text-xs font-semibold">
                        Active
                      </span>
                    ) : (
                      <span
                        title={inv.void_reason || 'Voided'}
                        className="inline-block rounded-full bg-red-100 text-red-800 px-2.5 py-0.5 text-xs font-semibold"
                      >
                        Void
                      </span>
                    )}
                  </td>
                  <td className="p-3 text-right space-x-2 whitespace-nowrap">
                    <Link
                      href={'/staff/invoices/' + inv.id + '/print/'}
                      className="inline-block rounded-md bg-[#004aad] hover:bg-[#003b8a] text-white text-xs font-semibold px-3 py-1.5"
                    >
                      PDF / Print
                    </Link>
                    {user.role === 'admin' && inv.status === 'active' && (
                      <button
                        type="button"
                        onClick={() => {
                          setVoidingId(inv.id)
                          setVoidReason('')
                        }}
                        className="rounded-md border border-red-300 text-red-700 hover:bg-red-50 text-xs font-semibold px-2.5 py-1.5"
                      >
                        Void
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Void Confirmation Modal */}
      {voidingId && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-5 shadow-xl space-y-4">
            <h3 className="text-base font-bold text-slate-900">Void Proforma Invoice</h3>
            <p className="text-xs text-slate-600">
              Voiding keeps the invoice in the audit log and never reuses its sequential number.
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Reason for voiding *
              </label>
              <input
                type="text"
                value={voidReason}
                onChange={(e) => setVoidReason(e.target.value)}
                placeholder="e.g. Customer changed roof gauge — reissued"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setVoidingId(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!voidReason.trim()}
                onClick={() => handleVoid(voidingId)}
                className="rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold px-4 py-2 text-sm disabled:opacity-50"
              >
                Confirm Void
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
