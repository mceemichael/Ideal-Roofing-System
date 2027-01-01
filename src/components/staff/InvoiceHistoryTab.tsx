'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { formatDisplayDate, formatNaira } from '@/lib/staff/constants'
import type {
  CategoryRow,
  InvoiceItemRow,
  InvoiceRow,
  PriceItemRow,
  SafeStaffUser,
} from '@/lib/staff/db'
import { buildInvoiceDuplicateDraft, isNegotiatedRate, type InvoiceDuplicateDraft } from '@/lib/staff/duplicate'
import { buildVerifyUrl, isValidVerifyTokenFormat } from '@/lib/staff/verify'

type InvoiceWithCat = InvoiceRow & { category_label?: string; has_negotiated_rates?: number }

interface Props {
  user: SafeStaffUser
  categories: CategoryRow[]
  refreshKey: number
  priceItems: PriceItemRow[]
  onDuplicate: (draft: InvoiceDuplicateDraft) => void
}

export default function InvoiceHistoryTab({
  user,
  categories,
  refreshKey,
  priceItems,
  onDuplicate,
}: Props) {
  const [invoices, setInvoices] = useState<InvoiceWithCat[]>([])
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')
  const [category, setCategory] = useState('')
  const [status, setStatus] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [voidingId, setVoidingId] = useState<string | null>(null)
  const [voidReason, setVoidReason] = useState('')
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null)
  const [detail, setDetail] = useState<{ invoice: InvoiceWithCat; items: InvoiceItemRow[] } | null>(null)
  const [detailLoadingId, setDetailLoadingId] = useState<string | null>(null)
  const [verifyCopied, setVerifyCopied] = useState(false)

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

  async function handleDuplicate(id: string) {
    setDuplicatingId(id)
    setError(null)
    try {
      const res = await fetch('/api/staff/invoices/' + id + '/', { cache: 'no-store' })
      const json = (await res.json()) as {
        invoice?: InvoiceRow
        items?: InvoiceItemRow[]
        error?: string
      }
      if (!res.ok || !json.invoice) {
        setError(json.error || 'Could not load invoice to duplicate')
        return
      }
      // Refresh prices so duplicated lines use the latest locked selling prices
      let latestPrices = priceItems
      try {
        const pRes = await fetch('/api/staff/prices/', { cache: 'no-store' })
        if (pRes.ok) {
          const pj = (await pRes.json()) as { items?: PriceItemRow[] }
          if (Array.isArray(pj.items)) latestPrices = pj.items
        }
      } catch {
        // fall back to prices already loaded by the portal
      }
      onDuplicate(buildInvoiceDuplicateDraft(json.invoice, json.items || [], latestPrices))
    } catch {
      setError('Network error loading invoice to duplicate')
    } finally {
      setDuplicatingId(null)
    }
  }

  async function copyVerifyLink(url: string) {
    try {
      await navigator.clipboard.writeText(url)
      setVerifyCopied(true)
      setTimeout(() => setVerifyCopied(false), 2500)
    } catch {
      window.prompt('Copy this verification link:', url)
    }
  }

  async function handleDetails(inv: InvoiceWithCat) {
    setVerifyCopied(false)
    setDetailLoadingId(inv.id)
    setError(null)
    try {
      const res = await fetch('/api/staff/invoices/' + inv.id + '/', { cache: 'no-store' })
      const json = (await res.json()) as {
        invoice?: InvoiceRow
        items?: InvoiceItemRow[]
        error?: string
      }
      if (!res.ok || !json.invoice) {
        setError(json.error || 'Could not load invoice details')
        return
      }
      setDetail({ invoice: { ...inv, ...json.invoice }, items: json.items || [] })
    } catch {
      setError('Network error loading invoice details')
    } finally {
      setDetailLoadingId(null)
    }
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
                    {inv.has_negotiated_rates === 1 && (
                      <div
                        title="One or more items were billed at a negotiated rate different from the price list"
                        className="mt-1 inline-block rounded-full bg-amber-100 text-amber-800 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide"
                      >
                        Negotiated rates
                      </div>
                    )}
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
                    <button
                      type="button"
                      disabled={detailLoadingId === inv.id}
                      onClick={() => handleDetails(inv)}
                      className="rounded-md border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-semibold px-2.5 py-1.5 disabled:opacity-50"
                    >
                      {detailLoadingId === inv.id ? 'Loading…' : 'Details'}
                    </button>
                    <button
                      type="button"
                      disabled={duplicatingId === inv.id}
                      onClick={() => handleDuplicate(inv.id)}
                      title={'Start a new invoice pre-filled from #' + inv.invoice_number}
                      className="rounded-md border border-[#004aad] text-[#004aad] hover:bg-blue-50 text-xs font-semibold px-2.5 py-1.5 disabled:opacity-50"
                    >
                      {duplicatingId === inv.id ? 'Loading…' : 'Duplicate'}
                    </button>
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

      {/* Internal Invoice Details Modal (not shown to customers) */}
      {detail && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-2 sm:p-4 overflow-hidden" data-modal="invoice-detail">
          <div className="bg-white rounded-xl max-w-3xl w-full shadow-xl max-h-[calc(100dvh-1rem)] sm:max-h-[calc(100dvh-2rem)] flex flex-col overflow-hidden">
            {/* Pinned header */}
            <div className="shrink-0 flex flex-wrap items-start justify-between gap-2 border-b border-slate-200 px-4 py-3 sm:px-5">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Invoice #{detail.invoice.invoice_number}{' '}
                  <span className="text-sm font-medium text-slate-500">
                    ({detail.invoice.category_label || detail.invoice.category_key})
                  </span>
                </h3>
                <div className="text-xs text-slate-600">
                  {detail.invoice.customer_name} · {formatDisplayDate(detail.invoice.issue_date)} ·
                  Prepared by {detail.invoice.prepared_by} ·{' '}
                  {detail.invoice.status === 'void' ? 'Voided' : 'Active'}
                </div>
              </div>
              <span className="rounded-full bg-slate-100 text-slate-600 px-2.5 py-0.5 text-[11px] font-semibold">
                Internal view — list prices are not shown on the customer PDF
              </span>
            </div>

            {/* Scrollable body */}
            <div
              className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5 space-y-4"
              style={{ WebkitOverflowScrolling: 'touch' }}
              data-modal-body="invoice-detail"
            >
            {detail.items.some((it) => isNegotiatedRate(it)) && (
              <div className="rounded-lg bg-amber-50 border border-amber-300 px-3 py-2 text-xs text-amber-900">
                This invoice has negotiated (haggled) item rates, highlighted below.
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse min-w-[600px]">
                <thead>
                  <tr className="bg-slate-100 text-slate-700 text-xs uppercase">
                    <th className="text-left p-2 border-b">Item</th>
                    <th className="text-center p-2 border-b">Qty</th>
                    <th className="text-center p-2 border-b">Unit</th>
                    <th className="text-right p-2 border-b">List Price</th>
                    <th className="text-right p-2 border-b">Billed Rate</th>
                    <th className="text-right p-2 border-b">Difference</th>
                    <th className="text-right p-2 border-b">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {detail.items.map((it) => {
                    const negotiated = isNegotiatedRate(it)
                    const listPrice =
                      it.is_custom !== 1 && it.list_unit_price !== null && it.list_unit_price !== undefined
                        ? Number(it.list_unit_price)
                        : null
                    const diff = listPrice !== null ? Number(it.unit_price) - listPrice : 0
                    return (
                      <tr key={it.id} className={negotiated ? 'bg-amber-50' : ''}>
                        <td className="p-2">
                          {it.item_name}
                          {it.is_custom === 1 && (
                            <span className="ml-1 text-[10px] uppercase text-slate-400">custom</span>
                          )}
                        </td>
                        <td className="p-2 text-center tabular-nums">{it.quantity}</td>
                        <td className="p-2 text-center">{it.unit}</td>
                        <td className="p-2 text-right tabular-nums text-slate-600">
                          {listPrice !== null ? formatNaira(listPrice) : '—'}
                        </td>
                        <td
                          className={
                            'p-2 text-right tabular-nums ' +
                            (negotiated ? 'font-bold text-amber-800' : '')
                          }
                        >
                          {formatNaira(it.unit_price)}
                        </td>
                        <td
                          className={
                            'p-2 text-right tabular-nums ' +
                            (negotiated ? 'font-semibold text-amber-800' : 'text-slate-400')
                          }
                        >
                          {negotiated
                            ? (diff < 0 ? '-' : '+') + formatNaira(Math.abs(diff)) + '/unit'
                            : '—'}
                        </td>
                        <td className="p-2 text-right tabular-nums font-semibold">
                          {formatNaira(it.amount)}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            <div className="text-sm text-right space-y-0.5">
              <div className="text-slate-600">Subtotal: {formatNaira(detail.invoice.subtotal)}</div>
              {detail.invoice.discount_amount > 0 && (
                <div className="text-red-600">
                  Discount: -{formatNaira(detail.invoice.discount_amount)}
                </div>
              )}
              <div className="font-extrabold text-[#004aad]">
                Total: {formatNaira(detail.invoice.total_cost)}
              </div>
            </div>

            {isValidVerifyTokenFormat(detail.invoice.verify_token) && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 space-y-2">
                <div className="font-semibold text-slate-900">Customer verification link (QR code on the PDF)</div>
                <div className="break-all font-mono text-[11px]">
                  {buildVerifyUrl(detail.invoice.verify_token as string)}
                </div>
                <div className="flex flex-wrap gap-2">
                  <a
                    href={buildVerifyUrl(detail.invoice.verify_token as string)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-md border border-[#004aad] text-[#004aad] hover:bg-blue-50 font-semibold px-3 py-1.5"
                  >
                    Verify Page
                  </a>
                  <button
                    type="button"
                    onClick={() => copyVerifyLink(buildVerifyUrl(detail.invoice.verify_token as string))}
                    className="rounded-md border border-slate-300 hover:bg-white font-semibold px-3 py-1.5"
                  >
                    {verifyCopied ? 'Copied!' : 'Copy Verify Link'}
                  </button>
                </div>
              </div>
            )}

            </div>

            {/* Pinned footer */}
            <div className="shrink-0 border-t border-slate-200 bg-white px-4 py-3 sm:px-5 flex flex-wrap items-center justify-end gap-2">
              {detail.invoice.status !== 'void' && (
                <Link
                  href={'/staff/sales/?fromPi=' + encodeURIComponent(String(detail.invoice.invoice_number))}
                  className="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-4 py-2 text-sm"
                >
                  Record Sale
                </Link>
              )}
              {detail.invoice.status !== 'void' && (
                <Link
                  href={'/staff/receipts/?fromPi=' + encodeURIComponent(String(detail.invoice.invoice_number))}
                  className="rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-semibold px-4 py-2 text-sm"
                >
                  Issue Receipt
                </Link>
              )}
              <Link
                href={'/staff/invoices/' + detail.invoice.id + '/print/'}
                className="rounded-lg bg-[#004aad] hover:bg-[#003b8a] text-white font-semibold px-4 py-2 text-sm"
              >
                Open PDF / Print
              </Link>
              <button
                type="button"
                onClick={() => setDetail(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Void Confirmation Modal */}
      {voidingId && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-5 shadow-xl max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain space-y-4">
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
