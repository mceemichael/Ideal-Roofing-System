'use client'

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { COMPANY, formatDisplayDate, todayIsoDate } from '@/lib/staff/constants'
import type { SafeStaffUser } from '@/lib/staff/db'
import type {
  GutterStockInRow,
  GutterStockLine,
  StockStatus,
  StockSummary,
  StoneStockInRow,
  StoneStockLine,
  UnmatchedSale,
  AluzincStockInRow,
  AluzincStockLine,
} from '@/lib/staff/stock'

type TabKey = 'stone' | 'gutter' | 'aluzinc' | 'in'
type StockCat = 'stone' | 'gutter' | 'aluzinc'

interface StockData {
  stoneInventory: StoneStockLine[]
  gutterInventory: GutterStockLine[]
  aluzincInventory: AluzincStockLine[]
  stoneIn: StoneStockInRow[]
  gutterIn: GutterStockInRow[]
  aluzincIn: AluzincStockInRow[]
  unmatchedSales: UnmatchedSale[]
  summary: StockSummary
}

const STATUS_OPTIONS: Array<'All' | StockStatus> = ['All', 'Out of stock', 'Low stock', 'In stock', 'Not counted']

function naira(v: number | null | undefined): string {
  if (v === null || v === undefined) return '—'
  return '₦' + Number(v).toLocaleString('en-NG', { maximumFractionDigits: 2 })
}
function qty(v: number | null | undefined): string {
  if (v === null || v === undefined) return '—'
  return Number(v).toLocaleString('en-NG', { maximumFractionDigits: 3 })
}
function dmy(v: string | null | undefined): string {
  if (!v) return '—'
  try {
    return formatDisplayDate(v)
  } catch {
    return v
  }
}

function StatusBadge({ status, detail }: { status: StockStatus; detail?: string }) {
  const cls =
    status === 'Out of stock'
      ? 'bg-red-100 text-red-800'
      : status === 'Low stock'
        ? 'bg-amber-100 text-amber-800'
        : status === 'Not counted'
          ? 'bg-slate-200 text-slate-700'
          : 'bg-emerald-100 text-emerald-800'
  const specific = !!detail && detail !== status
  return (
    <span
      title={specific ? detail : undefined}
      className={
        'inline-block px-2 py-0.5 text-xs font-semibold ' +
        (specific ? 'max-w-[12rem] whitespace-normal rounded-xl text-center leading-snug sm:max-w-none sm:whitespace-nowrap ' : 'rounded-full whitespace-nowrap ') +
        cls
      }
    >
      {detail || status}
    </span>
  )
}

function StockProductName({ name, sku }: { name: string | null | undefined; sku?: string }) {
  return (
    <div className="stock-product-content">
      <span className="block">{name}</span>
      {sku && <span className="block font-mono text-xs font-normal text-slate-500">SKU: {sku}</span>}
    </div>
  )
}

const inputCls = 'w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm focus:border-[#004aad] focus:outline-none'

export default function StockApp({ initialUser }: { initialUser: SafeStaffUser }) {
  const user = initialUser
  const [data, setData] = useState<StockData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<TabKey>('stone')
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'All' | StockStatus>('All')
  const [inCategory, setInCategory] = useState<StockCat>('stone')
  const [showInForm, setShowInForm] = useState(false)
  const [showSkuForm, setShowSkuForm] = useState(false)
  const [editing, setEditing] = useState<{ category: StockCat; row: StoneStockLine | GutterStockLine } | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/staff/stock/', { cache: 'no-store' })
      if (res.status === 401) {
        window.location.href = '/staff/login/'
        return
      }
      if (res.status === 403) {
        window.location.href = '/staff/'
        return
      }
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Failed to load stock book')
      setData(json)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load stock book')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  async function handleLogout() {
    await fetch('/api/staff/auth/logout/', { method: 'POST' })
    window.location.href = '/staff/login/'
  }

  const q = search.trim().toLowerCase()
  const stoneRows = useMemo(() => {
    if (!data) return []
    return data.stoneInventory.filter(
      (r) =>
        (statusFilter === 'All' || r.status === statusFilter) &&
        (!q || [r.sku, r.product, r.colour, r.grade, r.notes].some((x) => String(x ?? '').toLowerCase().includes(q)))
    )
  }, [data, q, statusFilter])
  const aluzincRows = useMemo(() => {
    if (!data) return []
    return (data.aluzincInventory ?? []).filter(
      (r) =>
        (statusFilter === 'All' || r.status === statusFilter) &&
        (!q || [r.sku, r.product, r.colour, r.grade, r.notes].some((x) => String(x ?? '').toLowerCase().includes(q)))
    )
  }, [data, q, statusFilter])
  const gutterRows = useMemo(() => {
    if (!data) return []
    return data.gutterInventory.filter(
      (r) =>
        (statusFilter === 'All' || r.status === statusFilter) &&
        (!q || [r.sku, r.item, r.notes, r.status, r.status_detail].some((x) => String(x ?? '').toLowerCase().includes(q)))
    )
  }, [data, q, statusFilter])

  async function voidStockIn(category: StockCat, id: string, restore: boolean) {
    const reason = restore ? '' : window.prompt('Reason for voiding this stock-in entry?') || ''
    if (!restore && !reason.trim()) return
    const res = await fetch(`/api/staff/stock/in/${encodeURIComponent(id)}/void/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ category, reason, restore }),
    })
    const json = await res.json().catch(() => ({}))
    if (!res.ok) {
      setError(json.error || 'Failed to update stock-in entry')
      return
    }
    setNotice(restore ? 'Stock-in entry restored.' : 'Stock-in entry voided.')
    load()
  }

  const exportType = tab === 'stone' ? 'stone-inventory' : tab === 'gutter' ? 'gutter-inventory' : tab === 'aluzinc' ? 'aluzinc-inventory' : inCategory === 'stone' ? 'stone-in' : inCategory === 'aluzinc' ? 'aluzinc-in' : 'gutter-in'
  const s = data?.summary

  return (
    <div className="min-h-screen flex flex-col">
      <header className="bg-[#004aad] text-white shadow-sm">
        <div className="max-w-7xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={COMPANY.logoPath} alt="Ideal Roofing System" className="h-10 w-auto rounded-sm" />
            <div>
              <div className="font-bold text-sm sm:text-base leading-tight">Ideal Roofing System — Staff Portal</div>
              <div className="text-xs text-blue-100">Stock Book (Admin only)</div>
            </div>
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
              { href: '/staff/sales/', label: 'Sales' },
              { href: '/staff/stock-in/', label: 'Stock-In' },
              { href: '/staff/receipts/', label: 'Receipts' },
              { href: '/staff/?tab=users', label: 'Users' },
            ].map((l) => (
              <Link key={l.href} href={l.href} className="px-4 py-3 text-sm font-semibold whitespace-nowrap border-b-2 border-transparent text-slate-600 hover:text-slate-900">
                {l.label}
              </Link>
            ))}
            <span className="px-4 py-3 text-sm font-semibold whitespace-nowrap border-b-2 border-[#004aad] text-[#004aad]">Stock</span>
          </div>
        </nav>
      </header>

      <main className="max-w-7xl w-full mx-auto px-4 py-6 flex-1 space-y-4">
        {error && <div className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">{error}</div>}
        {notice && (
          <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-800 flex justify-between">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice(null)} className="text-xs underline">Dismiss</button>
          </div>
        )}

        {s && (
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            {[
              { label: 'Total Stock Cost', value: naira(s.totalStockCost), sub: `Stone ${naira(s.stoneStockCost)} · Gutter ${naira(s.gutterStockCost)} · Alu Zinc ${naira(s.aluzincStockCost)}` },
              { label: 'Total Stock at Selling', value: naira(s.totalStockAtSelling), sub: `Stone ${naira(s.stoneStockAtSelling)} · Gutter ${naira(s.gutterStockAtSelling)} · Alu Zinc ${naira(s.aluzincStockAtSelling)}` },
              { label: 'Out of Stock', value: String(s.outOfStock), sub: 'SKUs' },
              { label: 'Low Stock', value: String(s.lowStock), sub: 'SKUs at or below reorder' },
              { label: 'Not Counted', value: String(s.notCounted), sub: 'SKUs without an opening count' },
            ].map((c) => (
              <div key={c.label} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{c.label}</div>
                <div className="mt-1 text-xl font-bold text-slate-900">{c.value}</div>
                <div className="text-[11px] text-slate-500">{c.sub}</div>
              </div>
            ))}
          </div>
        )}

        {data && data.unmatchedSales.length > 0 && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
            <div className="font-semibold">
              {data.unmatchedSales.length} “From store” sale{data.unmatchedSales.length === 1 ? '' : 's'} did not match a stock SKU, so {data.unmatchedSales.length === 1 ? 'it was' : 'they were'} not deducted:
            </div>
            <ul className="mt-2 space-y-1">
              {data.unmatchedSales.map((u) => (
                <li key={u.origin + u.id}>
                  {dmy(u.sale_date)} · {u.customer_name || '—'}{u.pi_number ? ` (PI ${u.pi_number})` : ''} · {u.product_or_item || '—'} / {u.colour || '—'}{u.category === 'stone' || u.category === 'aluzinc' ? ` / ${u.grade || '—'}` : ''} · qty {qty(u.qty)} ·{' '}
                  <span className="italic">{u.reason}</span>{u.origin === 'portal' ? ' · recorded in portal' : ''}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200">
          {([
            ['stone', 'Stone Inventory'],
            ['gutter', 'Gutter Inventory'],
            ['aluzinc', 'Alu Zinc Inventory'],
            ['in', 'Stock-In Log'],
          ] as Array<[TabKey, string]>).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={'px-4 py-2 text-sm font-semibold border-b-2 -mb-px ' + (tab === k ? 'border-[#004aad] text-[#004aad]' : 'border-transparent text-slate-600 hover:text-slate-900')}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search SKU, product, colour…" className={inputCls + ' max-w-xs'} />
          {tab !== 'in' ? (
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as 'All' | StockStatus)} className={inputCls + ' max-w-[160px]'}>
              {STATUS_OPTIONS.map((o) => (
                <option key={o} value={o}>{o}</option>
              ))}
            </select>
          ) : (
            <select value={inCategory} onChange={(e) => setInCategory(e.target.value as StockCat)} className={inputCls + ' max-w-[160px]'}>
              <option value="stone">Stone In</option>
              <option value="gutter">Gutter In</option>
              <option value="aluzinc">Alu Zinc In</option>
            </select>
          )}
          <div className="flex-1" />
          <button type="button" onClick={() => { setShowInForm(true); setShowSkuForm(false) }} className="rounded-md bg-[#004aad] px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-800">+ Record Stock-In</button>
          <button type="button" onClick={() => { setShowSkuForm(true); setShowInForm(false) }} className="rounded-md border border-[#004aad] px-3 py-1.5 text-sm font-semibold text-[#004aad] hover:bg-blue-50">+ Add SKU</button>
          <a href={`/api/staff/stock/export/?type=${exportType}`} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-100">Export CSV</a>
          <button type="button" onClick={load} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100">Refresh</button>
        </div>

        {showInForm && data && (
          <StockInForm
            data={data}
            defaultCategory={tab === 'gutter' || (tab === 'in' && inCategory === 'gutter') ? 'gutter' : tab === 'aluzinc' || (tab === 'in' && inCategory === 'aluzinc') ? 'aluzinc' : 'stone'}
            onClose={() => setShowInForm(false)}
            onSaved={() => { setShowInForm(false); setNotice('Stock-in recorded.'); load() }}
          />
        )}
        {showSkuForm && (
          <SkuForm
            defaultCategory={tab === 'gutter' ? 'gutter' : tab === 'aluzinc' ? 'aluzinc' : 'stone'}
            onClose={() => setShowSkuForm(false)}
            onSaved={() => { setShowSkuForm(false); setNotice('SKU added.'); load() }}
          />
        )}
        {editing && (
          <EditSkuForm
            category={editing.category}
            row={editing.row}
            onClose={() => setEditing(null)}
            onSaved={() => { setEditing(null); setNotice('SKU updated.'); load() }}
          />
        )}

        {loading && !data ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-slate-500">Loading stock book…</div>
        ) : data ? (
          <>
            {tab === 'stone' && (
              <div className="stock-inventory-scroll overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
                <table className="stock-inventory-table min-w-full text-sm">
                  <thead className="bg-slate-100 text-xs uppercase text-slate-600">
                    <tr>
                      {['Product', 'Colour', 'Grade', 'Unit', 'Opening', 'Received', 'Sold', 'Current', 'Reorder', 'Status', 'Cost', 'Selling', 'Stock Cost', 'Stock at Selling', 'Count Date', ''].map((h) => (
                        <th key={h} className={'px-2 py-2 text-left whitespace-nowrap' + (h === 'Product' || h === 'Item' ? ' stock-product-cell' : '')}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {stoneRows.map((r) => (
                      <tr key={r.id} className="border-t border-slate-100 hover:bg-slate-50" title={r.notes || undefined}>
                        <td className="stock-product-cell px-2 py-1.5 font-medium"><StockProductName name={r.product} sku={r.sku} /></td>
                        <td className="px-2 py-1.5">{r.colour || '—'}</td>
                        <td className="px-2 py-1.5">{r.grade || '—'}</td>
                        <td className="px-2 py-1.5">{r.unit || '—'}</td>
                        <td className="px-2 py-1.5 text-right">{qty(r.opening_qty)}</td>
                        <td className="px-2 py-1.5 text-right">{qty(r.received)}</td>
                        <td className="px-2 py-1.5 text-right">{qty(r.sold)}</td>
                        <td className="px-2 py-1.5 text-right font-semibold">{qty(r.current)}</td>
                        <td className="px-2 py-1.5 text-right">{qty(r.reorder_level)}</td>
                        <td className="px-2 py-1.5"><StatusBadge status={r.status} /></td>
                        <td className="px-2 py-1.5 text-right">{naira(r.cost_price)}</td>
                        <td className="px-2 py-1.5 text-right">{naira(r.selling_price)}</td>
                        <td className="px-2 py-1.5 text-right">{naira(r.stock_cost)}</td>
                        <td className="px-2 py-1.5 text-right">{naira(r.stock_at_selling)}</td>
                        <td className="px-2 py-1.5 whitespace-nowrap">{dmy(r.count_date)}</td>
                        <td className="px-2 py-1.5">
                          <button type="button" onClick={() => setEditing({ category: 'stone', row: r })} className="text-xs font-semibold text-[#004aad] hover:underline whitespace-nowrap">Edit / Recount</button>
                        </td>
                      </tr>
                    ))}
                    {stoneRows.length === 0 && <tr><td colSpan={16} className="px-3 py-6 text-center text-slate-500">No matching stone SKUs.</td></tr>}
                  </tbody>
                </table>
              </div>
            )}

            {tab === 'aluzinc' && (
              <>
              <div className="stock-inventory-scroll overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
                <table className="stock-inventory-table min-w-full text-sm">
                  <thead className="bg-slate-100 text-xs uppercase text-slate-600">
                    <tr>
                      {['Product', 'Colour', 'Gauge', 'Unit', 'Opening', 'Received', 'Sold', 'Current', 'Reorder', 'Status', 'Cost', 'Selling', 'Stock Cost', 'Stock at Selling', 'Count Date', ''].map((h) => (
                        <th key={h} className={'px-2 py-2 text-left whitespace-nowrap' + (h === 'Product' || h === 'Item' ? ' stock-product-cell' : '')}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {aluzincRows.map((r) => (
                      <tr key={r.id} className="border-t border-slate-100 hover:bg-slate-50" title={r.notes || undefined}>
                        <td className="stock-product-cell px-2 py-1.5 font-medium"><StockProductName name={r.product} sku={r.sku} /></td>
                        <td className="px-2 py-1.5">{r.colour || '—'}</td>
                        <td className="px-2 py-1.5">{r.grade || '—'}</td>
                        <td className="px-2 py-1.5">{r.unit || '—'}</td>
                        <td className="px-2 py-1.5 text-right">{qty(r.opening_qty)}</td>
                        <td className="px-2 py-1.5 text-right">{qty(r.received)}</td>
                        <td className="px-2 py-1.5 text-right">{qty(r.sold)}</td>
                        <td className="px-2 py-1.5 text-right font-semibold">{qty(r.current)}</td>
                        <td className="px-2 py-1.5 text-right">{qty(r.reorder_level)}</td>
                        <td className="px-2 py-1.5"><StatusBadge status={r.status} /></td>
                        <td className="px-2 py-1.5 text-right">{naira(r.cost_price)}</td>
                        <td className="px-2 py-1.5 text-right">{naira(r.selling_price)}</td>
                        <td className="px-2 py-1.5 text-right">{naira(r.stock_cost)}</td>
                        <td className="px-2 py-1.5 text-right">{naira(r.stock_at_selling)}</td>
                        <td className="px-2 py-1.5 whitespace-nowrap">{dmy(r.count_date)}</td>
                        <td className="px-2 py-1.5">
                          <button type="button" onClick={() => setEditing({ category: 'aluzinc', row: r })} className="text-xs font-semibold text-[#004aad] hover:underline whitespace-nowrap">Edit / Recount</button>
                        </td>
                      </tr>
                    ))}
                    {aluzincRows.length === 0 && <tr><td colSpan={16} className="px-3 py-6 text-center text-slate-500">No matching Alu Zinc SKUs.</td></tr>}
                  </tbody>
                </table>
              </div>
              <div className="rounded-b-xl px-3 py-2 text-xs text-slate-500">Alu Zinc is counted in bundles. Only “From store” Alu Zinc Sales deduct from this stock.</div>
              </>
            )}

            {tab === 'gutter' && (
              <div className="stock-inventory-scroll overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
                <table className="stock-inventory-table min-w-full text-sm">
                  <thead className="bg-slate-100 text-xs uppercase text-slate-600">
                    <tr>
                      {['Item', 'Tracks Colour', 'Unit', 'Opening B', 'Opening W', 'Received B', 'Received W', 'Sold B', 'Sold W', 'Current B', 'Current W', 'Current Total', 'Reorder', 'Status', 'Cost', 'Selling', 'Stock Cost', 'Stock at Selling', 'Count Date', ''].map((h) => (
                        <th key={h} className={'px-2 py-2 text-left whitespace-nowrap' + (h === 'Product' || h === 'Item' ? ' stock-product-cell' : '')}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {gutterRows.map((r) => {
                      const tracks = Number(r.tracks_colour) === 1
                      return (
                        <tr key={r.id} className="border-t border-slate-100 hover:bg-slate-50" title={r.notes || undefined}>
                          <td className="stock-product-cell px-2 py-1.5 font-medium"><StockProductName name={r.item} sku={r.sku} /></td>
                          <td className="px-2 py-1.5">{tracks ? 'Yes' : 'No'}</td>
                          <td className="px-2 py-1.5">{r.unit || '—'}</td>
                          <td className="px-2 py-1.5 text-right">{qty(r.opening_black)}</td>
                          <td className="px-2 py-1.5 text-right">{tracks ? qty(r.opening_white) : '—'}</td>
                          <td className="px-2 py-1.5 text-right">{qty(r.received_black)}</td>
                          <td className="px-2 py-1.5 text-right">{tracks ? qty(r.received_white) : '—'}</td>
                          <td className="px-2 py-1.5 text-right">{qty(r.sold_black)}</td>
                          <td className="px-2 py-1.5 text-right">{tracks ? qty(r.sold_white) : '—'}</td>
                          <td className="px-2 py-1.5 text-right">{qty(r.current_black)}</td>
                          <td className="px-2 py-1.5 text-right">{tracks ? qty(r.current_white) : '—'}</td>
                          <td className="px-2 py-1.5 text-right font-semibold">{qty(r.current_total)}</td>
                          <td className="px-2 py-1.5 text-right">{qty(r.reorder_level)}</td>
                          <td className="px-2 py-1.5"><StatusBadge status={r.status} detail={r.status_detail} /></td>
                          <td className="px-2 py-1.5 text-right">{naira(r.cost_price)}</td>
                          <td className="px-2 py-1.5 text-right">{naira(r.selling_price)}</td>
                          <td className="px-2 py-1.5 text-right">{naira(r.stock_cost)}</td>
                          <td className="px-2 py-1.5 text-right">{naira(r.stock_at_selling)}</td>
                          <td className="px-2 py-1.5 whitespace-nowrap">{dmy(r.count_date)}</td>
                          <td className="px-2 py-1.5">
                            <button type="button" onClick={() => setEditing({ category: 'gutter', row: r })} className="text-xs font-semibold text-[#004aad] hover:underline whitespace-nowrap">Edit / Recount</button>
                          </td>
                        </tr>
                      )
                    })}
                    {gutterRows.length === 0 && <tr><td colSpan={20} className="px-3 py-6 text-center text-slate-500">No matching gutter SKUs.</td></tr>}
                  </tbody>
                </table>
                <div className="px-3 py-2 text-xs text-slate-500">Accessories with Tracks Colour = No are counted as one total (shown in the B columns, including N/A receipts and sales).</div>
              </div>
            )}

            {tab === 'in' && (
              <div className="stock-inventory-scroll overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
                <table className="stock-inventory-table min-w-full text-sm">
                  <thead className="bg-slate-100 text-xs uppercase text-slate-600">
                    <tr>
                      {[inCategory === 'gutter' ? 'Item' : 'Product', 'Date', 'Supplier', 'Colour', ...(inCategory === 'stone' ? ['Grade'] : inCategory === 'aluzinc' ? ['Gauge'] : []), 'Qty', 'Unit Cost', 'Line Total', 'Notes', 'Recorded By', ''].map((h, i) => (
                        <th key={h + i} className={'px-2 py-2 text-left whitespace-nowrap' + (i === 0 ? ' stock-product-cell' : '')}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {(inCategory === 'stone' ? data.stoneIn : inCategory === 'aluzinc' ? data.aluzincIn ?? [] : data.gutterIn)
                      .filter((r) => !q || Object.values(r).some((x) => String(x ?? '').toLowerCase().includes(q)))
                      .map((r) => {
                        const item = inCategory === 'gutter' ? (r as GutterStockInRow).item : (r as StoneStockInRow).product
                        return (
                          <tr key={r.id} className={'border-t border-slate-100 ' + (r.is_voided ? 'stock-voided-row bg-red-50 text-slate-400 line-through' : 'hover:bg-slate-50')}>
                            <td className="stock-product-cell px-2 py-1.5 font-medium"><StockProductName name={item} /></td>
                            <td className="px-2 py-1.5 whitespace-nowrap">{dmy(r.entry_date)}</td>
                            <td className="px-2 py-1.5">{r.supplier || '—'}</td>
                            <td className="px-2 py-1.5">{r.colour || '—'}</td>
                            {inCategory !== 'gutter' && <td className="px-2 py-1.5">{(r as StoneStockInRow).grade || '—'}</td>}
                            <td className="px-2 py-1.5 text-right">{qty(r.qty)}</td>
                            <td className="px-2 py-1.5 text-right">{naira(r.unit_cost)}</td>
                            <td className="px-2 py-1.5 text-right">{naira(r.line_total)}</td>
                            <td className="px-2 py-1.5 max-w-md truncate" title={r.notes || undefined}>{r.notes || ''}</td>
                            <td className="px-2 py-1.5 text-xs">{r.created_by_username || '—'}</td>
                            <td className="px-2 py-1.5 whitespace-nowrap">
                              {r.is_voided ? (
                                <button type="button" onClick={() => voidStockIn(inCategory, r.id, true)} className="text-xs font-semibold text-emerald-700 hover:underline no-underline">Restore</button>
                              ) : (
                                <button type="button" onClick={() => voidStockIn(inCategory, r.id, false)} className="text-xs font-semibold text-red-700 hover:underline">Void</button>
                              )}
                              {r.is_voided && r.void_reason && <span className="ml-2 text-xs no-underline">({r.void_reason})</span>}
                            </td>
                          </tr>
                        )
                      })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        ) : null}
      </main>
    </div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block text-xs font-semibold text-slate-600">
      {label}
      <div className="mt-1">{children}</div>
    </label>
  )
}

function StockInForm({ data, defaultCategory, onClose, onSaved }: { data: StockData; defaultCategory: StockCat; onClose: () => void; onSaved: () => void }) {
  const [category, setCategory] = useState<StockCat>(defaultCategory)
  const [skuId, setSkuId] = useState('')
  const [form, setForm] = useState({ entry_date: todayIsoDate(), supplier: '', qty: '', unit_cost: '', notes: '' })
  const [err, setErr] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const skus = category === 'stone' ? data.stoneInventory : category === 'aluzinc' ? data.aluzincInventory ?? [] : data.gutterInventory
  const [gutterColour, setGutterColour] = useState<'Black' | 'White' | 'N/A'>('Black')

  async function submit(e: FormEvent) {
    e.preventDefault()
    setErr(null)
    const sku = skus.find((x) => x.id === skuId)
    if (!sku) {
      setErr('Choose the SKU that was received.')
      return
    }
    const body: Record<string, unknown> = { category, ...form }
    if (category === 'stone' || category === 'aluzinc') {
      const st = sku as StoneStockLine
      body.product = st.product
      body.colour = st.colour
      body.grade = st.grade
    } else {
      const g = sku as GutterStockLine
      body.item = g.item
      body.colour = Number(g.tracks_colour) === 1 ? gutterColour : 'N/A'
    }
    setSaving(true)
    const res = await fetch('/api/staff/stock/in/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const json = await res.json().catch(() => ({}))
    setSaving(false)
    if (!res.ok) {
      setErr(json.error || 'Failed to record stock-in')
      return
    }
    onSaved()
  }

  const selectedGutter = category === 'gutter' ? (skus.find((x) => x.id === skuId) as GutterStockLine | undefined) : undefined
  const lineTotal = Number(form.qty) && Number(form.unit_cost) ? Number(form.qty) * Number(form.unit_cost) : null

  return (
    <form onSubmit={submit} className="rounded-xl border border-[#004aad]/30 bg-white p-4 shadow-sm space-y-3">
      <div className="font-semibold text-slate-800">Record Stock-In (delivery received)</div>
      {err && <div className="text-sm text-red-700">{err}</div>}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Field label="Category">
          <select value={category} onChange={(e) => { setCategory(e.target.value as StockCat); setSkuId('') }} className={inputCls}>
            <option value="stone">Stone In</option>
            <option value="gutter">Gutter In</option>
            <option value="aluzinc">Alu Zinc In</option>
          </select>
        </Field>
        <Field label="Date">
          <input type="date" value={form.entry_date} onChange={(e) => setForm({ ...form, entry_date: e.target.value })} className={inputCls} required />
        </Field>
        <Field label="SKU">
          <select value={skuId} onChange={(e) => setSkuId(e.target.value)} className={inputCls} required>
            <option value="">Choose…</option>
            {skus.map((x) => (
              <option key={x.id} value={x.id}>
                {category !== 'gutter'
                  ? `${x.sku} · ${(x as StoneStockLine).product} ${(x as StoneStockLine).colour ?? ''} ${(x as StoneStockLine).grade ?? ''}`
                  : `${x.sku} · ${(x as GutterStockLine).item}`}
              </option>
            ))}
          </select>
        </Field>
        {category === 'gutter' && (
          <Field label="Colour">
            <select value={selectedGutter && Number(selectedGutter.tracks_colour) !== 1 ? 'N/A' : gutterColour} disabled={!!selectedGutter && Number(selectedGutter.tracks_colour) !== 1} onChange={(e) => setGutterColour(e.target.value as 'Black' | 'White' | 'N/A')} className={inputCls}>
              <option value="Black">Black</option>
              <option value="White">White</option>
              <option value="N/A">N/A</option>
            </select>
          </Field>
        )}
        <Field label="Supplier">
          <input value={form.supplier} onChange={(e) => setForm({ ...form, supplier: e.target.value })} className={inputCls} />
        </Field>
        <Field label="Quantity">
          <input type="number" step="any" value={form.qty} onChange={(e) => setForm({ ...form, qty: e.target.value })} className={inputCls} required />
        </Field>
        <Field label="Unit cost (₦)">
          <input type="number" step="any" min="0" value={form.unit_cost} onChange={(e) => setForm({ ...form, unit_cost: e.target.value })} className={inputCls} />
        </Field>
        <Field label="Line total">
          <div className="px-2 py-1.5 text-sm text-slate-700">{lineTotal === null ? '—' : naira(lineTotal)}</div>
        </Field>
        <div className="col-span-2 md:col-span-4">
          <Field label="Notes">
            <input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inputCls} />
          </Field>
        </div>
      </div>
      <div className="flex gap-2">
        <button type="submit" disabled={saving} className="rounded-md bg-[#004aad] px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-50">{saving ? 'Saving…' : 'Save Stock-In'}</button>
        <button type="button" onClick={onClose} className="rounded-md border border-slate-300 px-4 py-1.5 text-sm">Cancel</button>
      </div>
    </form>
  )
}

function SkuForm({ defaultCategory, onClose, onSaved }: { defaultCategory: StockCat; onClose: () => void; onSaved: () => void }) {
  const [category, setCategory] = useState<StockCat>(defaultCategory)
  const [f, setF] = useState<Record<string, string>>({ sku: '', product: '', item: '', colour: '', grade: '', unit: '', opening_qty: '', opening_black: '', opening_white: '', reorder_level: '', cost_price: '', selling_price: '', count_date: '', notes: '', tracks_colour: 'Yes' })
  const [err, setErr] = useState<string | null>(null)
  const set = (k: string, v: string) => setF((p) => ({ ...p, [k]: v }))

  async function submit(e: FormEvent) {
    e.preventDefault()
    setErr(null)
    const res = await fetch('/api/staff/stock/sku/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...f, category }) })
    const json = await res.json().catch(() => ({}))
    if (!res.ok) {
      setErr(json.error || 'Failed to add SKU')
      return
    }
    onSaved()
  }

  return (
    <form onSubmit={submit} className="rounded-xl border border-[#004aad]/30 bg-white p-4 shadow-sm space-y-3">
      <div className="font-semibold text-slate-800">Add SKU</div>
      {err && <div className="text-sm text-red-700">{err}</div>}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Field label="Category">
          <select value={category} onChange={(e) => setCategory(e.target.value as StockCat)} className={inputCls}>
            <option value="stone">Stone</option>
            <option value="gutter">Gutter / Accessory</option>
            <option value="aluzinc">Alu Zinc</option>
          </select>
        </Field>
        <Field label="SKU"><input value={f.sku} onChange={(e) => set('sku', e.target.value)} className={inputCls} required /></Field>
        {category !== 'gutter' ? (
          <>
            <Field label="Product"><input value={f.product} onChange={(e) => set('product', e.target.value)} className={inputCls} required /></Field>
            <Field label="Colour"><input value={f.colour} onChange={(e) => set('colour', e.target.value)} className={inputCls} /></Field>
            <Field label={category === 'aluzinc' ? 'Gauge' : 'Grade'}><input value={f.grade} onChange={(e) => set('grade', e.target.value)} className={inputCls} /></Field>
            <Field label="Opening (blank = not counted)"><input type="number" step="any" value={f.opening_qty} onChange={(e) => set('opening_qty', e.target.value)} className={inputCls} /></Field>
          </>
        ) : (
          <>
            <Field label="Item"><input value={f.item} onChange={(e) => set('item', e.target.value)} className={inputCls} required /></Field>
            <Field label="Tracks colour">
              <select value={f.tracks_colour} onChange={(e) => set('tracks_colour', e.target.value)} className={inputCls}>
                <option value="Yes">Yes</option>
                <option value="No">No</option>
              </select>
            </Field>
            <Field label="Opening Black / total"><input type="number" step="any" value={f.opening_black} onChange={(e) => set('opening_black', e.target.value)} className={inputCls} /></Field>
            {f.tracks_colour === 'Yes' && <Field label="Opening White"><input type="number" step="any" value={f.opening_white} onChange={(e) => set('opening_white', e.target.value)} className={inputCls} /></Field>}
          </>
        )}
        <Field label="Unit"><input value={f.unit} onChange={(e) => set('unit', e.target.value)} className={inputCls} placeholder={category === 'stone' ? 'sqm / pc' : category === 'aluzinc' ? 'bundle' : 'pc'} /></Field>
        <Field label="Reorder level"><input type="number" step="any" value={f.reorder_level} onChange={(e) => set('reorder_level', e.target.value)} className={inputCls} /></Field>
        <Field label="Cost price (₦)"><input type="number" step="any" value={f.cost_price} onChange={(e) => set('cost_price', e.target.value)} className={inputCls} /></Field>
        <Field label="Selling price (₦)"><input type="number" step="any" value={f.selling_price} onChange={(e) => set('selling_price', e.target.value)} className={inputCls} /></Field>
        <Field label="Count date"><input type="date" value={f.count_date} onChange={(e) => set('count_date', e.target.value)} className={inputCls} /></Field>
        <div className="col-span-2"><Field label="Notes"><input value={f.notes} onChange={(e) => set('notes', e.target.value)} className={inputCls} /></Field></div>
      </div>
      <div className="flex gap-2">
        <button type="submit" className="rounded-md bg-[#004aad] px-4 py-1.5 text-sm font-semibold text-white">Save SKU</button>
        <button type="button" onClick={onClose} className="rounded-md border border-slate-300 px-4 py-1.5 text-sm">Cancel</button>
      </div>
    </form>
  )
}

function EditSkuForm({ category, row, onClose, onSaved }: { category: StockCat; row: StoneStockLine | GutterStockLine; onClose: () => void; onSaved: () => void }) {
  const r = row as unknown as Record<string, unknown>
  const str = (k: string) => (r[k] === null || r[k] === undefined ? '' : String(r[k]))
  const fields =
    category !== 'gutter'
      ? ['product', 'colour', 'grade', 'unit', 'opening_qty', 'reorder_level', 'cost_price', 'selling_price', 'count_date', 'notes']
      : ['item', 'unit', 'opening_black', 'opening_white', 'reorder_level', 'cost_price', 'selling_price', 'count_date', 'notes']
  const [f, setF] = useState<Record<string, string>>(() => Object.fromEntries(fields.map((k) => [k, str(k)])))
  const [tracks, setTracks] = useState(Number(r.tracks_colour) === 1 ? 'Yes' : 'No')
  const [err, setErr] = useState<string | null>(null)
  const labels: Record<string, string> = {
    opening_qty: 'Opening (physical count; blank = not counted)',
    opening_black: category === 'gutter' && Number(r.tracks_colour) !== 1 ? 'Opening total (physical count)' : 'Opening Black (physical count)',
    opening_white: 'Opening White (physical count)',
    count_date: 'Count date (receipts/sales after this date count)',
    cost_price: 'Cost price (₦)',
    selling_price: 'Selling price (₦)',
    reorder_level: 'Reorder level',
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setErr(null)
    const body: Record<string, unknown> = { ...f }
    if (category === 'gutter') body.tracks_colour = tracks
    const res = await fetch(`/api/staff/stock/sku/${category}/${encodeURIComponent(row.id)}/`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const json = await res.json().catch(() => ({}))
    if (!res.ok) {
      setErr(json.error || 'Failed to update SKU')
      return
    }
    onSaved()
  }

  return (
    <form onSubmit={submit} className="rounded-xl border border-[#004aad]/30 bg-white p-4 shadow-sm space-y-3">
      <div className="font-semibold text-slate-800">
        Edit / Recount {row.sku} — {category !== 'gutter' ? `${(row as StoneStockLine).product} ${(row as StoneStockLine).colour ?? ''} ${(row as StoneStockLine).grade ?? ''}` : (row as GutterStockLine).item}
      </div>
      <div className="text-xs text-slate-500">For a new physical count, enter the counted quantity as Opening and set Count date to the day it was counted. Later receipts and “From store” sales are then added or deducted automatically.</div>
      {err && <div className="text-sm text-red-700">{err}</div>}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {fields.map((k) => (
          <div key={k} className={k === 'notes' ? 'col-span-2 md:col-span-4' : ''}>
            <Field label={labels[k] || k.replace(/_/g, ' ')}>
              <input
                type={k === 'count_date' ? 'date' : ['opening_qty', 'opening_black', 'opening_white', 'reorder_level', 'cost_price', 'selling_price'].includes(k) ? 'number' : 'text'}
                step="any"
                value={f[k]}
                onChange={(e) => setF((p) => ({ ...p, [k]: e.target.value }))}
                className={inputCls}
              />
            </Field>
          </div>
        ))}
        {category === 'gutter' && (
          <Field label="Tracks colour">
            <select value={tracks} onChange={(e) => setTracks(e.target.value)} className={inputCls}>
              <option value="Yes">Yes</option>
              <option value="No">No</option>
            </select>
          </Field>
        )}
      </div>
      <div className="flex gap-2">
        <button type="submit" className="rounded-md bg-[#004aad] px-4 py-1.5 text-sm font-semibold text-white">Save Changes</button>
        <button type="button" onClick={onClose} className="rounded-md border border-slate-300 px-4 py-1.5 text-sm">Cancel</button>
      </div>
    </form>
  )
}
