'use client'

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { COMPANY, formatDisplayDate } from '@/lib/staff/constants'
import type { SafeStaffUser } from '@/lib/staff/db'
import {
  RECEIPT_PAYMENT_METHODS,
  canVoidReceipts,
  computeReceiptBalance,
  deriveReceiptStatus,
  nairaToWords,
  type ReceiptItem,
  type ReceiptOut,
} from '@/lib/staff/receipts'

interface Summary {
  count: number
  totalCollected: number
  paidCount: number
  partPaidCount: number
  voidedCount: number
}

interface Prefill {
  source: 'invoice' | 'sale' | 'deposit'
  invoice_id: string | null
  sale_id: string | null
  deposit_id: string | null
  pi_number: string | null
  customer_name: string
  customer_phone: string | null
  customer_address: string | null
  description: string
  items: ReceiptItem[]
  total_order_amount: number
  amount_paid_now: number
  previously_receipted: number
  total_paid_to_date: number
  payment_method: string
  previous_receipts: Array<{ id: string; receipt_number: string; receipt_date: string; amount_paid_now: number }>
  invoice_voided: boolean
  sale_voided: boolean
}

interface FormState {
  receiptDate: string
  piNumber: string
  invoiceId: string | null
  saleId: string | null
  depositId: string | null
  customerName: string
  customerPhone: string
  customerAddress: string
  description: string
  items: ReceiptItem[]
  totalOrderAmount: string
  amountPaidNow: string
  totalPaidToDate: string
  paymentMethod: string
  paymentReference: string
  receivedBy: string
  notes: string
}

function todayLagos(): string {
  return new Date(Date.now() + 60 * 60 * 1000).toISOString().slice(0, 10)
}

function naira(n: number | null | undefined): string {
  const v = Number(n)
  if (!Number.isFinite(v)) return '₦0'
  const hasKobo = Math.abs(v - Math.round(v)) > 0.004
  return '₦' + v.toLocaleString('en-NG', { minimumFractionDigits: hasKobo ? 2 : 0, maximumFractionDigits: 2 })
}

function num(s: string): number {
  const n = Number(String(s).replace(/[₦,\s]/g, ''))
  return Number.isFinite(n) ? n : 0
}

function verifyUrl(token: string): string {
  return 'https://idealroofingsystem.com/verify/' + token + '/'
}

function statusBadge(r: ReceiptOut) {
  if (r.is_voided) return 'bg-red-100 text-red-700 border-red-300'
  return r.payment_status === 'PAID'
    ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
    : 'bg-amber-100 text-amber-800 border-amber-300'
}

export default function ReceiptsApp({ initialUser }: { initialUser: SafeStaffUser }) {
  const user = initialUser
  const isAdmin = canVoidReceipts(user.role)

  const [receipts, setReceipts] = useState<ReceiptOut[]>([])
  const [summary, setSummary] = useState<Summary | null>(null)
  const [nextNumber, setNextNumber] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')

  const [formOpen, setFormOpen] = useState(false)
  const [form, setForm] = useState<FormState | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [prefillInfo, setPrefillInfo] = useState<Prefill | null>(null)
  const [piLookup, setPiLookup] = useState('')
  const [prefilling, setPrefilling] = useState(false)
  const [saving, setSaving] = useState(false)
  const [created, setCreated] = useState<ReceiptOut | null>(null)

  const [voiding, setVoiding] = useState<ReceiptOut | null>(null)
  const [voidReason, setVoidReason] = useState('')
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const sp = new URLSearchParams()
      if (q.trim()) sp.set('q', q.trim())
      if (status) sp.set('status', status)
      if (from) sp.set('from', from)
      if (to) sp.set('to', to)
      const res = await fetch('/api/staff/receipts/?' + sp.toString(), { cache: 'no-store' })
      if (res.status === 401) {
        window.location.href = '/staff/login/'
        return
      }
      const json = (await res.json()) as { receipts?: ReceiptOut[]; summary?: Summary; nextReceiptNumber?: string; error?: string }
      if (!res.ok) throw new Error(json.error || 'Could not load receipts')
      setReceipts(json.receipts || [])
      setSummary(json.summary || null)
      setNextNumber(json.nextReceiptNumber || '')
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load receipts')
    } finally {
      setLoading(false)
    }
  }, [q, status, from, to])

  useEffect(() => {
    const t = setTimeout(load, 200)
    return () => clearTimeout(t)
  }, [load])

  async function handleLogout() {
    await fetch('/api/staff/auth/logout/', { method: 'POST' }).catch(() => {})
    window.location.href = '/staff/login/'
  }

  function blankForm(): FormState {
    return {
      receiptDate: todayLagos(),
      piNumber: '',
      invoiceId: null,
      saleId: null,
      depositId: null,
      customerName: '',
      customerPhone: '',
      customerAddress: '',
      description: '',
      items: [],
      totalOrderAmount: '',
      amountPaidNow: '',
      totalPaidToDate: '',
      paymentMethod: '',
      paymentReference: '',
      receivedBy: user.displayName,
      notes: '',
    }
  }

  function openNew() {
    setForm(blankForm())
    setPrefillInfo(null)
    setPiLookup('')
    setFormError(null)
    setCreated(null)
    setFormOpen(true)
  }

  const applyPrefill = useCallback(
    async (params: Record<string, string>) => {
      setPrefilling(true)
      setFormError(null)
      try {
        const sp = new URLSearchParams(params)
        const res = await fetch('/api/staff/receipts/prefill/?' + sp.toString(), { cache: 'no-store' })
        const json = (await res.json()) as { prefill?: Prefill; error?: string }
        if (!res.ok || !json.prefill) throw new Error(json.error || 'Could not load details')
        const p = json.prefill
        setPrefillInfo(p)
        setForm((f) => ({
          ...(f ?? blankForm()),
          piNumber: p.pi_number || '',
          invoiceId: p.invoice_id,
          saleId: p.sale_id,
          depositId: p.deposit_id,
          customerName: p.customer_name || '',
          customerPhone: p.customer_phone || '',
          customerAddress: p.customer_address || '',
          description: p.description || '',
          items: p.items || [],
          totalOrderAmount: p.total_order_amount ? String(p.total_order_amount) : '',
          amountPaidNow: p.amount_paid_now ? String(p.amount_paid_now) : '',
          totalPaidToDate: p.total_paid_to_date ? String(p.total_paid_to_date) : '',
          paymentMethod: p.payment_method || (f?.paymentMethod ?? ''),
        }))
        if (p.pi_number) setPiLookup(p.pi_number)
      } catch (err) {
        setFormError(err instanceof Error ? err.message : 'Could not load details')
      } finally {
        setPrefilling(false)
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user.displayName]
  )

  // 1-click entry: /staff/receipts/?fromSale=<id> | ?fromPi=<invoice_number> | ?fromDeposit=<id> | ?new=1
  useEffect(() => {
    if (typeof window === 'undefined') return
    const sp = new URLSearchParams(window.location.search)
    const fromSale = (sp.get('fromSale') || '').trim()
    const fromPi = (sp.get('fromPi') || '').trim()
    const fromDeposit = (sp.get('fromDeposit') || '').trim()
    const isNew = sp.get('new') === '1'
    if (fromSale || fromPi || fromDeposit || isNew) {
      setForm(blankForm())
      setPrefillInfo(null)
      setFormError(null)
      setCreated(null)
      setFormOpen(true)
      if (fromSale) applyPrefill({ saleId: fromSale })
      else if (fromPi) {
        setPiLookup(fromPi)
        applyPrefill({ piNumber: fromPi })
      } else if (fromDeposit) applyPrefill({ depositId: fromDeposit })
      window.history.replaceState(null, '', window.location.pathname)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const computed = useMemo(() => {
    if (!form) return null
    const total = num(form.totalOrderAmount)
    const paidNow = num(form.amountPaidNow)
    const paidToDate = form.totalPaidToDate.trim() === '' ? paidNow : num(form.totalPaidToDate)
    const balance = computeReceiptBalance(total, paidToDate)
    return { total, paidNow, paidToDate, balance, status: deriveReceiptStatus(balance), words: paidNow > 0 ? nairaToWords(paidNow) : '' }
  }, [form])

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((f) => (f ? { ...f, [key]: value } : f))
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!form) return
    setSaving(true)
    setFormError(null)
    try {
      const res = await fetch('/api/staff/receipts/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          receiptDate: form.receiptDate,
          piNumber: form.piNumber,
          invoiceId: form.invoiceId,
          saleId: form.saleId,
          depositId: form.depositId,
          customerName: form.customerName,
          customerPhone: form.customerPhone,
          customerAddress: form.customerAddress,
          description: form.description,
          items: form.items,
          totalOrderAmount: form.totalOrderAmount,
          amountPaidNow: form.amountPaidNow,
          totalPaidToDate: form.totalPaidToDate,
          paymentMethod: form.paymentMethod,
          paymentReference: form.paymentReference,
          receivedBy: form.receivedBy,
          notes: form.notes,
        }),
      })
      const json = (await res.json()) as { receipt?: ReceiptOut; error?: string }
      if (!res.ok || !json.receipt) throw new Error(json.error || 'Could not create receipt')
      setCreated(json.receipt)
      setNotice('Receipt #' + json.receipt.receipt_number + ' created.')
      load()
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not create receipt')
    } finally {
      setSaving(false)
    }
  }

  async function copyVerifyLink(r: ReceiptOut) {
    const url = verifyUrl(r.verify_token)
    try {
      await navigator.clipboard.writeText(url)
    } catch {
      window.prompt('Copy this verification link:', url)
    }
    setCopiedId(r.id)
    setTimeout(() => setCopiedId((c) => (c === r.id ? null : c)), 2000)
  }

  async function handleVoid() {
    if (!voiding || !voidReason.trim()) return
    const res = await fetch('/api/staff/receipts/' + voiding.id + '/void/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: voidReason.trim() }),
    })
    const json = (await res.json().catch(() => ({}))) as { error?: string }
    if (!res.ok) {
      setError(json.error || 'Could not void receipt')
    } else {
      setNotice('Receipt #' + voiding.receipt_number + ' voided.')
      load()
    }
    setVoiding(null)
    setVoidReason('')
  }

  async function handleRestore(r: ReceiptOut) {
    if (!window.confirm('Restore receipt #' + r.receipt_number + '?')) return
    const res = await fetch('/api/staff/receipts/' + r.id + '/void/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ restore: true }),
    })
    const json = (await res.json().catch(() => ({}))) as { error?: string }
    if (!res.ok) setError(json.error || 'Could not restore receipt')
    else {
      setNotice('Receipt #' + r.receipt_number + ' restored.')
      load()
    }
  }

  const inputCls = 'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm'

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="bg-[#004aad] text-white shadow-sm">
        <div className="max-w-7xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={COMPANY.logoPath} alt="Ideal Roofing System" className="h-10 w-auto rounded-sm" />
            <div>
              <div className="font-bold text-sm sm:text-base leading-tight">Ideal Roofing System — Staff Portal</div>
              <div className="text-xs text-blue-100">E-Receipts</div>
            </div>
          </div>
          <div className="flex items-center gap-2 sm:gap-3 text-xs sm:text-sm">
            <span className="rounded-full bg-white/15 px-3 py-1 font-medium">
              {user.displayName} <span className="uppercase text-[11px] text-amber-200">({user.role})</span>
            </span>
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-md bg-white text-[#004aad] hover:bg-blue-50 px-3 py-1.5 text-xs font-semibold"
            >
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
              { href: '/staff/stock-in/', label: 'Stock-In' },
            ].map((l) => (
              <Link
                key={l.href}
                href={l.href}
                className="px-4 py-3 text-sm font-semibold whitespace-nowrap border-b-2 border-transparent text-slate-600 hover:text-slate-900"
              >
                {l.label}
              </Link>
            ))}
            <span className="px-4 py-3 text-sm font-semibold whitespace-nowrap border-b-2 border-[#004aad] text-[#004aad]">
              Receipts
            </span>
          </div>
        </nav>
      </header>

      <main className="max-w-7xl w-full mx-auto px-4 py-6 flex-1 space-y-4">
        {error && (
          <div className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700 flex justify-between">
            <span>{error}</span>
            <button type="button" onClick={() => setError(null)} className="text-xs underline">Dismiss</button>
          </div>
        )}
        {notice && (
          <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-800 flex justify-between">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice(null)} className="text-xs underline">Dismiss</button>
          </div>
        )}

        {/* KPI strip */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[
            { label: 'Total Receipts', value: summary ? String(summary.count) : '—', cls: '' },
            { label: 'Total Collected', value: summary ? naira(summary.totalCollected) : '—', cls: '' },
            { label: 'Paid', value: summary ? String(summary.paidCount) : '—', cls: 'text-emerald-700' },
            { label: 'Part Paid', value: summary ? String(summary.partPaidCount) : '—', cls: 'text-amber-700' },
          ].map((k) => (
            <div key={k.label} className="bg-white rounded-xl border border-slate-200 p-3 shadow-sm">
              <div className="text-[11px] uppercase tracking-wide text-slate-500">{k.label}</div>
              <div className={'text-base sm:text-lg font-bold tabular-nums ' + (k.cls || 'text-slate-900')}>{k.value}</div>
            </div>
          ))}
        </div>
        {summary && summary.voidedCount > 0 && (
          <div className="text-xs text-slate-600">Voided receipts in this view: {summary.voidedCount} (not counted in totals)</div>
        )}

        {/* Filters */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex flex-wrap gap-3 items-end">
          <div className="flex-1 min-w-[220px]">
            <label className="block text-xs font-medium text-slate-600 mb-1">Search (Receipt #, Name, Phone, PI #)</label>
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="e.g. 10001, customer name, 0803…"
              className={inputCls}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Status</label>
            <select value={status} onChange={(e) => setStatus(e.target.value)} className={inputCls + ' bg-white'}>
              <option value="">All</option>
              <option value="PAID">PAID</option>
              <option value="PART PAID">PART PAID</option>
              <option value="VOIDED">VOIDED</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">From</label>
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">To</label>
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={inputCls} />
          </div>
          <button
            type="button"
            onClick={openNew}
            className="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-4 py-2 text-sm"
          >
            + New Receipt
          </button>
        </div>

        {/* Receipts table */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
          <table className="min-w-full text-xs sm:text-sm">
            <thead className="bg-slate-100 text-slate-700">
              <tr>
                {['Receipt #', 'Date', 'Customer', 'Phone', 'PI #', 'Description', 'Amount Received', 'Total Paid to Date', 'Balance', 'Method', 'Status', 'Received By', 'Actions'].map(
                  (h) => (
                    <th key={h} className="p-2 text-left font-semibold whitespace-nowrap">{h}</th>
                  )
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={13} className="p-6 text-center text-slate-500">Loading receipts…</td></tr>
              ) : receipts.length === 0 ? (
                <tr>
                  <td colSpan={13} className="p-6 text-center text-slate-500">
                    No receipts yet{nextNumber ? '. The next receipt will be #' + nextNumber : ''}.
                  </td>
                </tr>
              ) : (
                receipts.map((r) => (
                  <tr key={r.id} className={r.is_voided ? 'bg-slate-50 text-slate-400 line-through' : 'hover:bg-slate-50'}>
                    <td className="p-2 font-semibold whitespace-nowrap">#{r.receipt_number}</td>
                    <td className="p-2 whitespace-nowrap">{formatDisplayDate(r.receipt_date)}</td>
                    <td className="p-2">{r.customer_name}</td>
                    <td className="p-2 whitespace-nowrap">{r.customer_phone || '—'}</td>
                    <td className="p-2 whitespace-nowrap">{r.pi_number ? '#' + r.pi_number : '—'}</td>
                    <td className="p-2 max-w-[220px] truncate" title={r.description}>{r.description}</td>
                    <td className="p-2 text-right tabular-nums font-semibold whitespace-nowrap">{naira(r.amount_paid_now)}</td>
                    <td className="p-2 text-right tabular-nums whitespace-nowrap">{naira(r.total_paid_to_date)}</td>
                    <td className={'p-2 text-right tabular-nums whitespace-nowrap ' + (r.balance_remaining > 0 ? 'text-red-700 font-semibold' : '')}>
                      {naira(r.balance_remaining)}
                    </td>
                    <td className="p-2 whitespace-nowrap">{r.payment_method}</td>
                    <td className="p-2 text-center whitespace-nowrap">
                      <span className={'inline-block rounded-full border px-2 py-0.5 text-[11px] font-semibold ' + statusBadge(r)}>
                        {r.is_voided ? 'VOIDED' : r.payment_status}
                      </span>
                      {r.is_voided && r.void_reason ? <div className="text-[10px] text-red-600 no-underline">{r.void_reason}</div> : null}
                    </td>
                    <td className="p-2 whitespace-nowrap">{r.received_by}</td>
                    <td className="p-2 text-right whitespace-nowrap">
                      <a
                        href={'/staff/receipts/' + r.id + '/print/'}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-block rounded-md bg-[#004aad] hover:bg-[#003b8a] text-white px-2 py-1 text-xs font-semibold mr-1 no-underline"
                      >
                        Print / PDF
                      </a>
                      <button
                        type="button"
                        onClick={() => copyVerifyLink(r)}
                        className="rounded-md border border-slate-300 hover:bg-slate-50 px-2 py-1 text-xs font-medium mr-1"
                      >
                        {copiedId === r.id ? 'Copied!' : 'Copy Verify Link'}
                      </button>
                      <a
                        href={verifyUrl(r.verify_token)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-block rounded-md border border-slate-300 hover:bg-slate-50 px-2 py-1 text-xs font-medium mr-1"
                      >
                        Verify Page
                      </a>
                      {isAdmin && !r.is_voided && (
                        <button
                          type="button"
                          onClick={() => {
                            setVoidReason('')
                            setVoiding(r)
                          }}
                          className="rounded-md border border-red-300 text-red-700 hover:bg-red-50 px-2 py-1 text-xs font-medium"
                        >
                          Void
                        </button>
                      )}
                      {isAdmin && r.is_voided ? (
                        <button
                          type="button"
                          onClick={() => handleRestore(r)}
                          className="rounded-md border border-emerald-300 text-emerald-700 hover:bg-emerald-50 px-2 py-1 text-xs font-medium"
                        >
                          Restore
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-slate-500">
          Receipt numbers run in sequence from 10001. Only Admin can void or restore a receipt; voided receipts show as
          &ldquo;Voided Receipt&rdquo; when a client scans the QR code.
        </p>
      </main>

      {/* New receipt modal */}
      {formOpen && form && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-start justify-center overflow-y-auto p-3 sm:p-6">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-3xl my-4">
            <div className="flex items-center justify-between px-5 py-3 border-b border-slate-200">
              <h2 className="font-bold text-slate-900">
                {created ? 'Receipt #' + created.receipt_number + ' Created' : '+ New Receipt' + (nextNumber ? ' (next #' + nextNumber + ')' : '')}
              </h2>
              <button type="button" onClick={() => setFormOpen(false)} className="text-slate-500 hover:text-slate-900 text-xl leading-none">×</button>
            </div>

            {created ? (
              <div className="p-5 space-y-4">
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
                  Receipt <strong>#{created.receipt_number}</strong> for <strong>{created.customer_name}</strong> —{' '}
                  {naira(created.amount_paid_now)} ({created.payment_status}).
                  <div className="italic mt-1">{created.amount_in_words}</div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <a
                    href={'/staff/receipts/' + created.id + '/print/'}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-lg bg-[#004aad] hover:bg-[#003b8a] text-white font-semibold px-4 py-2 text-sm"
                  >
                    Print / Save PDF
                  </a>
                  <button
                    type="button"
                    onClick={() => copyVerifyLink(created)}
                    className="rounded-lg border border-slate-300 hover:bg-slate-50 font-semibold px-4 py-2 text-sm"
                  >
                    {copiedId === created.id ? 'Copied!' : 'Copy Verify Link'}
                  </button>
                  <button type="button" onClick={openNew} className="rounded-lg border border-emerald-300 text-emerald-700 hover:bg-emerald-50 font-semibold px-4 py-2 text-sm">
                    + Another Receipt
                  </button>
                  <button type="button" onClick={() => setFormOpen(false)} className="rounded-lg border border-slate-300 hover:bg-slate-50 font-semibold px-4 py-2 text-sm ml-auto">
                    Close
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="p-5 space-y-4">
                {formError && <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{formError}</div>}

                {/* Pull from PI */}
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Pull details from a Proforma Invoice # (or use &ldquo;Issue Receipt&rdquo; on a Sale, Invoice or Deposit)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={piLookup}
                      onChange={(e) => setPiLookup(e.target.value)}
                      placeholder="e.g. 37811"
                      className={inputCls}
                    />
                    <button
                      type="button"
                      disabled={prefilling || !piLookup.trim()}
                      onClick={() => applyPrefill({ piNumber: piLookup.trim() })}
                      className="rounded-lg bg-[#004aad] hover:bg-[#003b8a] disabled:opacity-50 text-white font-semibold px-4 py-2 text-sm whitespace-nowrap"
                    >
                      {prefilling ? 'Loading…' : 'Pull from PI'}
                    </button>
                  </div>
                  {prefillInfo && (
                    <div className="mt-2 text-xs text-slate-600 space-y-0.5">
                      <div>
                        Loaded from {prefillInfo.source}
                        {prefillInfo.pi_number ? ' (PI #' + prefillInfo.pi_number + ')' : ''}. Check the amounts before issuing.
                      </div>
                      {prefillInfo.previously_receipted > 0 && (
                        <div className="text-amber-700 font-semibold">
                          Already receipted: {naira(prefillInfo.previously_receipted)} (
                          {prefillInfo.previous_receipts.map((p) => '#' + p.receipt_number).join(', ')})
                        </div>
                      )}
                      {(prefillInfo.invoice_voided || prefillInfo.sale_voided) && (
                        <div className="text-red-700 font-semibold">Warning: the source record is voided.</div>
                      )}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Receipt Date *</label>
                    <input type="date" required value={form.receiptDate} onChange={(e) => set('receiptDate', e.target.value)} className={inputCls} />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">PI Number (optional)</label>
                    <input type="text" value={form.piNumber} onChange={(e) => set('piNumber', e.target.value)} className={inputCls} />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Received By *</label>
                    <input type="text" required value={form.receivedBy} onChange={(e) => set('receivedBy', e.target.value)} className={inputCls} />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Customer Name *</label>
                    <input type="text" required value={form.customerName} onChange={(e) => set('customerName', e.target.value)} className={inputCls} />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Customer Phone</label>
                    <input type="text" value={form.customerPhone} onChange={(e) => set('customerPhone', e.target.value)} className={inputCls} />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Customer Address</label>
                    <input type="text" value={form.customerAddress} onChange={(e) => set('customerAddress', e.target.value)} className={inputCls} />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Description (what the payment covers) *</label>
                  <input type="text" required value={form.description} onChange={(e) => set('description', e.target.value)} className={inputCls} />
                </div>

                {form.items.length > 0 && (
                  <div className="rounded-lg border border-slate-200 overflow-hidden">
                    <div className="flex items-center justify-between bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700">
                      <span>Line items shown on the receipt ({form.items.length})</span>
                      <button type="button" onClick={() => set('items', [])} className="text-red-600 underline">Remove items</button>
                    </div>
                    <table className="w-full text-xs">
                      <tbody className="divide-y divide-slate-100">
                        {form.items.map((it, i) => (
                          <tr key={i}>
                            <td className="px-3 py-1">{it.name}</td>
                            <td className="px-2 py-1 text-center">{it.qty ?? ''}</td>
                            <td className="px-2 py-1 text-center">{it.unit ?? ''}</td>
                            <td className="px-3 py-1 text-right tabular-nums">{it.amount !== null ? naira(it.amount) : ''}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Total Order Amount (₦) *</label>
                    <input type="text" inputMode="decimal" required value={form.totalOrderAmount} onChange={(e) => set('totalOrderAmount', e.target.value)} className={inputCls} />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Amount Paid — This Receipt (₦) *</label>
                    <input type="text" inputMode="decimal" required value={form.amountPaidNow} onChange={(e) => set('amountPaidNow', e.target.value)} className={inputCls} />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Total Paid to Date (₦)</label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={form.totalPaidToDate}
                      onChange={(e) => set('totalPaidToDate', e.target.value)}
                      placeholder="Defaults to amount paid now"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Payment Method *</label>
                    <select required value={form.paymentMethod} onChange={(e) => set('paymentMethod', e.target.value)} className={inputCls + ' bg-white'}>
                      <option value="">Select…</option>
                      {RECEIPT_PAYMENT_METHODS.map((m) => (
                        <option key={m} value={m}>{m}</option>
                      ))}
                      {form.paymentMethod && !(RECEIPT_PAYMENT_METHODS as readonly string[]).includes(form.paymentMethod) && (
                        <option value={form.paymentMethod}>{form.paymentMethod}</option>
                      )}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Payment Reference</label>
                    <input type="text" value={form.paymentReference} onChange={(e) => set('paymentReference', e.target.value)} className={inputCls} />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Notes (optional)</label>
                    <input type="text" value={form.notes} onChange={(e) => set('notes', e.target.value)} className={inputCls} />
                  </div>
                </div>

                {computed && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div>
                      <div className="text-[11px] uppercase text-slate-500">Balance Remaining</div>
                      <div className={'font-bold tabular-nums ' + (computed.balance > 0 ? 'text-red-700' : 'text-slate-900')}>{naira(computed.balance)}</div>
                    </div>
                    <div>
                      <div className="text-[11px] uppercase text-slate-500">Status</div>
                      <div className={'font-bold ' + (computed.status === 'PAID' ? 'text-emerald-700' : 'text-amber-700')}>{computed.status}</div>
                    </div>
                    <div className="col-span-2">
                      <div className="text-[11px] uppercase text-slate-500">Amount in Words</div>
                      <div className="italic font-semibold text-slate-900">{computed.words || '—'}</div>
                    </div>
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-1">
                  <button type="button" onClick={() => setFormOpen(false)} className="rounded-lg border border-slate-300 hover:bg-slate-50 font-semibold px-4 py-2 text-sm">
                    Cancel
                  </button>
                  <button type="submit" disabled={saving} className="rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold px-4 py-2 text-sm">
                    {saving ? 'Issuing…' : 'Issue Receipt'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Void modal (Admin only) */}
      {voiding && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md p-5 space-y-3">
            <h2 className="font-bold text-slate-900">Void Receipt #{voiding.receipt_number}</h2>
            <p className="text-sm text-slate-600">
              {voiding.customer_name} — {naira(voiding.amount_paid_now)}. The QR verification page will show this receipt as voided.
            </p>
            <label className="block text-xs font-medium text-slate-700">Reason for voiding *</label>
            <input type="text" value={voidReason} onChange={(e) => setVoidReason(e.target.value)} className={inputCls} autoFocus />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setVoiding(null)} className="rounded-lg border border-slate-300 hover:bg-slate-50 font-semibold px-4 py-2 text-sm">
                Cancel
              </button>
              <button
                type="button"
                disabled={!voidReason.trim()}
                onClick={handleVoid}
                className="rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white font-semibold px-4 py-2 text-sm"
              >
                Void Receipt
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
