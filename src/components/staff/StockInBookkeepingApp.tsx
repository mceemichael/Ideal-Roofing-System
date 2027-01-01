'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { formatDisplayDate, todayIsoDate } from '@/lib/staff/constants'
import type { SafeStaffUser } from '@/lib/staff/db'
import {
  BOOKKEEPING_CATEGORIES,
  BOOKKEEPING_UNITS,
  type BookkeepingRow,
} from '@/lib/staff/stock-in-bookkeeping'

const NOTE =
  'Staff bookkeeping only: entries recorded here do not change the Admin Stock Book or warehouse inventory.'

export default function StockInBookkeepingApp({ initialUser }: { initialUser: SafeStaffUser }) {
  const router = useRouter()
  const user = initialUser
  const isAdmin = user.role === 'admin'

  const [entries, setEntries] = useState<BookkeepingRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)

  // filters
  const [fCategory, setFCategory] = useState('')
  const [fFrom, setFFrom] = useState('')
  const [fTo, setFTo] = useState('')
  const [fQ, setFQ] = useState('')
  const [showVoided, setShowVoided] = useState(false)

  // form
  const [entryDate, setEntryDate] = useState(todayIsoDate())
  const [category, setCategory] = useState<string>('Stone-Coated')
  const [itemName, setItemName] = useState('')
  const [colour, setColour] = useState('')
  const [gauge, setGauge] = useState('')
  const [quantity, setQuantity] = useState('')
  const [unit, setUnit] = useState('pcs')
  const [supplier, setSupplier] = useState('')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)

  const query = useCallback(() => {
    const sp = new URLSearchParams()
    if (fCategory) sp.set('category', fCategory)
    if (fFrom) sp.set('from', fFrom)
    if (fTo) sp.set('to', fTo)
    if (fQ.trim()) sp.set('q', fQ.trim())
    if (showVoided) sp.set('includeVoided', '1')
    return sp.toString()
  }, [fCategory, fFrom, fTo, fQ, showVoided])

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const qs = query()
      const res = await fetch('/api/staff/stock-in-bookkeeping/' + (qs ? '?' + qs : ''), { cache: 'no-store' })
      if (res.status === 401) {
        window.location.href = '/staff/login/'
        return
      }
      const json = (await res.json()) as { entries?: BookkeepingRow[]; error?: string }
      if (!res.ok) setError(json.error || 'Failed to load the stock-in log')
      else setEntries(json.entries || [])
    } catch {
      setError('Network error loading the stock-in log')
    } finally {
      setLoading(false)
    }
  }, [query])

  useEffect(() => {
    load()
  }, [load])

  async function handleLogout() {
    await fetch('/api/staff/auth/logout/', { method: 'POST' })
    router.replace('/staff/login/')
    router.refresh()
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setMsg(null)
    if (!itemName.trim()) {
      setError('Item name is required')
      return
    }
    if (!(Number(quantity) > 0)) {
      setError('Quantity must be greater than zero')
      return
    }
    setSaving(true)
    try {
      const res = await fetch('/api/staff/stock-in-bookkeeping/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entry_date: entryDate,
          category,
          item_name: itemName,
          colour,
          gauge_or_size: gauge,
          quantity,
          unit,
          supplier,
          notes,
        }),
      })
      const json = (await res.json()) as { error?: string }
      if (!res.ok) {
        setError(json.error || 'Could not save the stock-in entry')
        return
      }
      setMsg('Stock-in recorded in the bookkeeping log.')
      setItemName('')
      setColour('')
      setGauge('')
      setQuantity('')
      setSupplier('')
      setNotes('')
      await load()
    } catch {
      setError('Network error saving the stock-in entry')
    } finally {
      setSaving(false)
    }
  }

  async function handleVoid(row: BookkeepingRow) {
    const reason = window.prompt('Reason for voiding this stock-in entry:')
    if (reason === null) return
    if (!reason.trim()) {
      setError('A void reason is required')
      return
    }
    const res = await fetch('/api/staff/stock-in-bookkeeping/' + encodeURIComponent(row.id) + '/void/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: reason.trim() }),
    })
    const json = (await res.json()) as { error?: string }
    if (!res.ok) setError(json.error || 'Could not void the entry')
    else await load()
  }

  async function handleRestore(row: BookkeepingRow) {
    const res = await fetch('/api/staff/stock-in-bookkeeping/' + encodeURIComponent(row.id) + '/void/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ restore: true }),
    })
    const json = (await res.json()) as { error?: string }
    if (!res.ok) setError(json.error || 'Could not restore the entry')
    else await load()
  }

  const input = 'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white'
  const label = 'block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1'

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="bg-[#004aad] text-white shadow-sm">
        <div className="max-w-7xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-bold text-sm sm:text-base leading-tight">Ideal Roofing System — Staff Portal</div>
            <div className="text-xs text-blue-100">Stock-In Bookkeeping Log</div>
          </div>
          <div className="flex items-center gap-2 sm:gap-3 text-xs sm:text-sm">
            <span className="rounded-full bg-white/15 px-3 py-1 font-medium">
              {user.displayName} <span className="uppercase text-[11px] text-amber-200">({user.role})</span>
            </span>
            <button type="button" onClick={handleLogout} className="rounded-md bg-white text-[#004aad] hover:bg-blue-50 px-3 py-1.5 text-xs font-semibold">
              Sign Out
            </button>
          </div>
        </div>
        <nav className="bg-white border-b border-slate-200 text-slate-700">
          <div className="max-w-7xl mx-auto px-4 flex gap-1 overflow-x-auto">
            {[
              { href: '/staff/?tab=new', label: 'New Invoice' },
              { href: '/staff/?tab=history', label: 'Invoice History' },
              { href: '/staff/?tab=deposits', label: 'Deposits' },
              { href: '/staff/?tab=prices', label: 'Price List' },
              ...(isAdmin ? [{ href: '/staff/?tab=users', label: 'Users' }] : []),
              { href: '/staff/sales/', label: 'Sales' },
              ...(isAdmin ? [{ href: '/staff/stock/', label: 'Stock' }] : []),
            ].map((l) => (
              <Link key={l.href} href={l.href} className="px-4 py-3 text-sm font-semibold whitespace-nowrap border-b-2 border-transparent text-slate-600 hover:text-slate-900">
                {l.label}
              </Link>
            ))}
            <span className="px-4 py-3 text-sm font-semibold whitespace-nowrap border-b-2 border-[#004aad] text-[#004aad]">Stock-In</span>
            <Link href="/staff/receipts/" className="px-4 py-3 text-sm font-semibold whitespace-nowrap border-b-2 border-transparent text-slate-600 hover:text-slate-900">
              Receipts
            </Link>
          </div>
        </nav>
      </header>

      <main className="max-w-7xl w-full mx-auto px-4 py-6 flex-1 space-y-4">
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">{NOTE}</div>

        {error && <div className="rounded-lg border border-red-300 bg-red-50 px-4 py-2 text-sm text-red-700">{error}</div>}
        {msg && <div className="rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-2 text-sm text-emerald-800">{msg}</div>}

        <form onSubmit={handleSubmit} className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 shadow-sm">
          <h2 className="text-sm font-bold uppercase tracking-wide text-slate-800 mb-3">Record Stock In</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={label}>Date *</label>
              <input type="date" required value={entryDate} onChange={(e) => setEntryDate(e.target.value)} className={input} />
            </div>
            <div>
              <label className={label}>Category *</label>
              <select value={category} onChange={(e) => setCategory(e.target.value)} className={input}>
                {BOOKKEEPING_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={label}>Item *</label>
              <input type="text" required value={itemName} onChange={(e) => setItemName(e.target.value)} placeholder="e.g. Milano, Rain Gutter, 20L Paint" className={input} />
            </div>
            <div>
              <label className={label}>Colour</label>
              <input type="text" value={colour} onChange={(e) => setColour(e.target.value)} placeholder="e.g. Black" className={input} />
            </div>
            <div>
              <label className={label}>Gauge / Size</label>
              <input type="text" value={gauge} onChange={(e) => setGauge(e.target.value)} placeholder="e.g. 0.55mm, 4L" className={input} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className={label}>Quantity *</label>
                <input type="number" step="any" min="0.001" required value={quantity} onChange={(e) => setQuantity(e.target.value)} className={input} />
              </div>
              <div>
                <label className={label}>Unit</label>
                <input type="text" list="bk-units" value={unit} onChange={(e) => setUnit(e.target.value)} className={input} />
                <datalist id="bk-units">
                  {BOOKKEEPING_UNITS.map((u) => (
                    <option key={u} value={u} />
                  ))}
                </datalist>
              </div>
            </div>
            <div>
              <label className={label}>Supplier</label>
              <input type="text" value={supplier} onChange={(e) => setSupplier(e.target.value)} className={input} />
            </div>
            <div className="sm:col-span-2">
              <label className={label}>Notes</label>
              <input type="text" value={notes} onChange={(e) => setNotes(e.target.value)} className={input} />
            </div>
          </div>
          <div className="mt-4">
            <button type="submit" disabled={saving} className="rounded-lg bg-[#004aad] hover:bg-[#003b8a] text-white text-sm font-semibold px-5 py-2.5 disabled:opacity-60">
              {saving ? 'Saving…' : 'Save Stock-In'}
            </button>
          </div>
        </form>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className={label}>Category</label>
              <select value={fCategory} onChange={(e) => setFCategory(e.target.value)} className={input}>
                <option value="">All</option>
                {BOOKKEEPING_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={label}>From</label>
              <input type="date" value={fFrom} onChange={(e) => setFFrom(e.target.value)} className={input} />
            </div>
            <div>
              <label className={label}>To</label>
              <input type="date" value={fTo} onChange={(e) => setFTo(e.target.value)} className={input} />
            </div>
            <div className="flex-1 min-w-[160px]">
              <label className={label}>Search</label>
              <input type="text" value={fQ} onChange={(e) => setFQ(e.target.value)} placeholder="Item, colour, supplier, notes…" className={input} />
            </div>
            <label className="flex items-center gap-2 text-sm text-slate-700 pb-2">
              <input type="checkbox" checked={showVoided} onChange={(e) => setShowVoided(e.target.checked)} /> Show voided
            </label>
            {isAdmin && (
              <a
                href={'/api/staff/stock-in-bookkeeping/export/?' + query()}
                className="rounded-md border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
              >
                Export CSV
              </a>
            )}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
          <table className="w-full text-sm border-collapse min-w-[760px]">
            <thead>
              <tr className="bg-slate-100 text-slate-700 text-xs uppercase">
                <th className="text-left p-3 border-b">Date</th>
                <th className="text-left p-3 border-b">Category</th>
                <th className="text-left p-3 border-b">Item</th>
                <th className="text-left p-3 border-b">Colour</th>
                <th className="text-left p-3 border-b">Gauge / Size</th>
                <th className="text-right p-3 border-b">Qty</th>
                <th className="text-left p-3 border-b">Unit</th>
                <th className="text-left p-3 border-b">Supplier</th>
                <th className="text-left p-3 border-b">Entered by</th>
                {isAdmin && <th className="text-right p-3 border-b">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={isAdmin ? 10 : 9} className="p-6 text-center text-slate-500">Loading…</td></tr>
              ) : entries.length === 0 ? (
                <tr><td colSpan={isAdmin ? 10 : 9} className="p-6 text-center text-slate-500">No stock-in entries yet.</td></tr>
              ) : (
                entries.map((r) => (
                  <tr key={r.id} className={r.is_voided ? 'bg-red-50/40 text-slate-400 line-through' : 'hover:bg-slate-50'}>
                    <td className="p-3 whitespace-nowrap">{formatDisplayDate(r.entry_date)}</td>
                    <td className="p-3">{r.category}</td>
                    <td className="p-3">
                      <div className="font-medium">{r.item_name}</div>
                      {r.notes && <div className="text-xs text-slate-500">{r.notes}</div>}
                      {r.is_voided ? <div className="text-xs text-red-600 no-underline">Voided{r.void_reason ? ': ' + r.void_reason : ''}</div> : null}
                    </td>
                    <td className="p-3">{r.colour || '—'}</td>
                    <td className="p-3">{r.gauge_or_size || '—'}</td>
                    <td className="p-3 text-right tabular-nums">{r.quantity}</td>
                    <td className="p-3">{r.unit || '—'}</td>
                    <td className="p-3">{r.supplier || '—'}</td>
                    <td className="p-3 capitalize">{r.created_by_username}</td>
                    {isAdmin && (
                      <td className="p-3 text-right whitespace-nowrap">
                        {r.is_voided ? (
                          <button type="button" onClick={() => handleRestore(r)} className="rounded border border-slate-300 text-xs px-2.5 py-1">Restore</button>
                        ) : (
                          <button type="button" onClick={() => handleVoid(r)} className="rounded border border-red-300 text-red-600 text-xs px-2.5 py-1">Void</button>
                        )}
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  )
}
