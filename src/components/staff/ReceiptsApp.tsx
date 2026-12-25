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
import { autoSplitAllocations, unallocatedAmount } from '@/lib/staff/receipt-allocations'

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
  category_name?: string | null
  paid_on_pi?: number | null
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

/** One PI attached to a combined (multi-PI) receipt. */
interface AttachedPi {
  invoiceId: string
  piNumber: string
  customerName: string
  categoryName: string
  piTotal: number
  alreadyPaid: number
  description: string
  items: ReceiptItem[]
  amountApplied: string
}

function piRemaining(p: AttachedPi): number {
  return Math.max(0, Math.round((p.piTotal - p.alreadyPaid) * 100) / 100)
}

function attachedFromPrefill(p: Prefill): AttachedPi | null {
  if (!p.invoice_id || !p.pi_number) return null
  const alreadyPaid =
    p.previously_receipted > 0 ? p.previously_receipted : Math.max(p.previously_receipted, p.paid_on_pi ?? 0)
  return {
    invoiceId: p.invoice_id,
    piNumber: p.pi_number,
    customerName: p.customer_name || '',
    categoryName: p.category_name || '',
    piTotal: p.total_order_amount || 0,
    alreadyPaid: Math.round(alreadyPaid * 100) / 100,
    description: p.description || '',
    items: p.items || [],
    amountApplied: '',
  }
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

  // Multi-PI (combined payment) state
  const [attachedPis, setAttachedPis] = useState<AttachedPi[]>([])
  const [splitCustom, setSplitCustom] = useState(false)
  const [addPiOpen, setAddPiOpen] = useState(false)
  const [addPiLookup, setAddPiLookup] = useState('')
  const [addingPi, setAddingPi] = useState(false)
  const multiMode = attachedPis.length >= 2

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

  // Lock background page scroll while the New Receipt popup is open (mobile Safari/Chrome).
  useEffect(() => {
    if (!formOpen || typeof document === 'undefined') return
    const prevBody = document.body.style.overflow
    const prevHtml = document.documentElement.style.overflow
    document.body.style.overflow = 'hidden'
    document.documentElement.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prevBody
      document.documentElement.style.overflow = prevHtml
    }
  }, [formOpen])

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

  function resetMulti() {
    setAttachedPis([])
    setSplitCustom(false)
    setAddPiOpen(false)
    setAddPiLookup('')
  }

  function openNew() {
    resetMulti()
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
        resetMulti()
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
      resetMulti()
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

  const multi = useMemo(() => {
    if (!multiMode || !form) return null
    const paidNow = num(form.amountPaidNow)
    const applied = attachedPis.map((p) => num(p.amountApplied))
    const left = unallocatedAmount(paidNow, applied)
    const totalOrder = Math.round(attachedPis.reduce((s, p) => s + p.piTotal, 0) * 100) / 100
    const prevAll = Math.round(attachedPis.reduce((s, p) => s + p.alreadyPaid, 0) * 100) / 100
    const paidToDate = Math.round((prevAll + paidNow) * 100) / 100
    const balance = computeReceiptBalance(totalOrder, paidToDate)
    const allPositive = applied.every((a) => a > 0)
    return {
      paidNow,
      applied,
      left,
      totalOrder,
      prevAll,
      paidToDate,
      balance,
      balanced: Math.abs(left) <= 0.01 && allPositive && paidNow > 0,
      status: deriveReceiptStatus(balance),
    }
  }, [multiMode, form, attachedPis])

  // Keep the split in step with Amount Paid Now while staff haven't customised it.
  useEffect(() => {
    if (!multiMode || splitCustom || !form) return
    const split = autoSplitAllocations(num(form.amountPaidNow), attachedPis.map(piRemaining))
    setAttachedPis((list) => {
      if (list.length === split.length && list.every((p, i) => num(p.amountApplied) === split[i] && p.amountApplied !== '')) return list
      return list.map((p, i) => ({ ...p, amountApplied: split[i] ? String(split[i]) : '0' }))
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [multiMode, splitCustom, form?.amountPaidNow, attachedPis.length])

  function applySplitToForm(list: AttachedPi[]) {
    const totalOrder = Math.round(list.reduce((s, p) => s + p.piTotal, 0) * 100) / 100
    setForm((f) =>
      f
        ? {
            ...f,
            piNumber: list.map((p) => p.piNumber).join(', '),
            invoiceId: null,
            saleId: null,
            depositId: null,
            totalOrderAmount: String(totalOrder),
            totalPaidToDate: '',
            items: list.flatMap((p) =>
              p.items.length
                ? p.items.map((it) => ({ ...it, name: 'PI #' + p.piNumber + ': ' + it.name }))
                : [{ name: 'PI #' + p.piNumber + (p.description ? ': ' + p.description : ''), qty: null, unit: null, unitPrice: null, amount: null }]
            ),
            description:
              f.description && attachedPis.length >= 2
                ? f.description
                : 'Payment for ' + list.map((p) => 'PI #' + p.piNumber + (p.categoryName ? ' (' + p.categoryName + ')' : '')).join(' and '),
          }
        : f
    )
  }

  async function addAnotherPi() {
    const piNo = addPiLookup.trim().replace(/^#/, '')
    if (!piNo || !form) return
    setAddingPi(true)
    setFormError(null)
    try {
      const res = await fetch('/api/staff/receipts/prefill/?piNumber=' + encodeURIComponent(piNo), { cache: 'no-store' })
      const json = (await res.json()) as { prefill?: Prefill; error?: string }
      if (!res.ok || !json.prefill) throw new Error(json.error || 'Could not load PI #' + piNo)
      const p = json.prefill
      if (p.invoice_voided) throw new Error('PI #' + piNo + ' is voided and cannot receive a payment')
      const next = attachedFromPrefill(p)
      if (!next) throw new Error('PI #' + piNo + ' could not be attached')

      let list = attachedPis
      if (list.length === 0) {
        // First attached PI = the PI already on the form (must be pulled / linked).
        let first: AttachedPi | null = null
        if (prefillInfo && prefillInfo.invoice_id) first = attachedFromPrefill(prefillInfo)
        if (!first && form.invoiceId && form.piNumber) {
          first = {
            invoiceId: form.invoiceId,
            piNumber: form.piNumber,
            customerName: form.customerName,
            categoryName: '',
            piTotal: num(form.totalOrderAmount),
            alreadyPaid: 0,
            description: form.description,
            items: form.items,
            amountApplied: '',
          }
        }
        if (!first && form.piNumber.trim() && /^\d+$/.test(form.piNumber.trim())) {
          const r2 = await fetch('/api/staff/receipts/prefill/?piNumber=' + encodeURIComponent(form.piNumber.trim()), { cache: 'no-store' })
          const j2 = (await r2.json()) as { prefill?: Prefill }
          if (r2.ok && j2.prefill) first = attachedFromPrefill(j2.prefill)
        }
        if (!first) throw new Error('First pull or enter the first PI (e.g. use "Pull from PI" above), then add the next PI')
        if (prefillInfo?.invoice_voided) throw new Error('PI #' + first.piNumber + ' is voided and cannot receive a payment')
        list = [first]
      }
      if (list.some((x) => x.invoiceId === next.invoiceId)) throw new Error('PI #' + next.piNumber + ' is already attached')
      const merged = [...list, next]
      const paidNow = num(form.amountPaidNow)
      const split = autoSplitAllocations(paidNow, merged.map(piRemaining))
      const withSplit = merged.map((x, i) => ({ ...x, amountApplied: split[i] ? String(split[i]) : '0' }))
      setAttachedPis(withSplit)
      setSplitCustom(false)
      applySplitToForm(withSplit)
      setAddPiLookup('')
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not add PI')
    } finally {
      setAddingPi(false)
    }
  }

  function removeAttachedPi(invoiceId: string) {
    const remaining = attachedPis.filter((p) => p.invoiceId !== invoiceId)
    if (remaining.length >= 2) {
      const split = splitCustom ? null : autoSplitAllocations(num(form?.amountPaidNow ?? ''), remaining.map(piRemaining))
      const list = split ? remaining.map((x, i) => ({ ...x, amountApplied: split[i] ? String(split[i]) : '0' })) : remaining
      setAttachedPis(list)
      applySplitToForm(list)
      return
    }
    // Back to a normal single-PI receipt.
    setAttachedPis([])
    setSplitCustom(false)
    setAddPiOpen(false)
    const only = remaining[0]
    if (only) {
      setForm((f) =>
        f
          ? {
              ...f,
              piNumber: only.piNumber,
              invoiceId: only.invoiceId,
              description: only.description || f.description,
              items: only.items,
              totalOrderAmount: only.piTotal ? String(only.piTotal) : '',
              totalPaidToDate: '',
            }
          : f
      )
      setPiLookup(only.piNumber)
    }
  }

  function autoSplitNow() {
    if (!form) return
    const split = autoSplitAllocations(num(form.amountPaidNow), attachedPis.map(piRemaining))
    setAttachedPis((list) => list.map((p, i) => ({ ...p, amountApplied: split[i] ? String(split[i]) : '0' })))
    setSplitCustom(false)
  }

  function setApplied(invoiceId: string, value: string) {
    setSplitCustom(true)
    setAttachedPis((list) => list.map((p) => (p.invoiceId === invoiceId ? { ...p, amountApplied: value } : p)))
  }

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((f) => (f ? { ...f, [key]: value } : f))
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!form) return
    if (multiMode && multi && !multi.balanced) {
      setFormError('Split the full amount paid across the attached PIs before issuing the receipt')
      return
    }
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
          ...(multiMode && multi
            ? {
                totalOrderAmount: multi.totalOrder,
                totalPaidToDate: multi.paidToDate,
                allocations: attachedPis.map((p) => ({ invoiceId: p.invoiceId, amountApplied: num(p.amountApplied) })),
              }
            : {}),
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
                    <td className="p-2 whitespace-nowrap">{r.pi_number
                        ? r.pi_number
                            .split(',')
                            .map((x) => '#' + x.trim().replace(/^#/, ''))
                            .join(', ')
                        : '—'}</td>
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
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-2 sm:p-4 overflow-hidden" data-modal="receipt-form">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-3xl max-h-[calc(100dvh-1rem)] sm:max-h-[calc(100dvh-2rem)] flex flex-col overflow-hidden">
            {/* Pinned header */}
            <div className="shrink-0 flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 sm:px-5">
              <h2 className="font-bold text-slate-900">
                {created ? 'Receipt #' + created.receipt_number + ' Created' : '+ New Receipt' + (nextNumber ? ' (next #' + nextNumber + ')' : '')}
              </h2>
              <button type="button" onClick={() => setFormOpen(false)} className="text-slate-500 hover:text-slate-900 text-xl leading-none">×</button>
            </div>

            {created ? (
              <div
                className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-4"
                style={{ WebkitOverflowScrolling: 'touch' }}
              >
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
              <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden">
                {/* Scrollable body */}
                <div
                  className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5 space-y-4"
                  style={{ WebkitOverflowScrolling: 'touch' }}
                  data-modal-body="receipt-form"
                >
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

                  {/* Multi-PI: one combined payment covering 2+ separate PIs */}
                  <div className="mt-3 border-t border-slate-200 pt-3">
                    {!addPiOpen ? (
                      <button
                        type="button"
                        onClick={() => setAddPiOpen(true)}
                        className="rounded-lg border border-[#004aad] text-[#004aad] hover:bg-blue-50 font-semibold px-3 py-1.5 text-xs sm:text-sm"
                        data-testid="add-another-pi"
                      >
                        + Add another PI
                      </button>
                    ) : (
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          Add another PI covered by this same payment (e.g. the client&apos;s water collector PI)
                        </label>
                        <div className="flex flex-wrap gap-2">
                          <input
                            type="text"
                            inputMode="numeric"
                            value={addPiLookup}
                            onChange={(e) => setAddPiLookup(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault()
                                addAnotherPi()
                              }
                            }}
                            placeholder="e.g. 67933"
                            className={inputCls + ' flex-1 min-w-[140px]'}
                          />
                          <button
                            type="button"
                            disabled={addingPi || !addPiLookup.trim()}
                            onClick={addAnotherPi}
                            className="rounded-lg bg-[#004aad] hover:bg-[#003b8a] disabled:opacity-50 text-white font-semibold px-4 py-2 text-sm whitespace-nowrap"
                          >
                            {addingPi ? 'Adding…' : 'Attach PI'}
                          </button>
                          {attachedPis.length === 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setAddPiOpen(false)
                                setAddPiLookup('')
                              }}
                              className="rounded-lg border border-slate-300 hover:bg-slate-50 font-semibold px-3 py-2 text-sm"
                            >
                              Cancel
                            </button>
                          )}
                        </div>
                        {attachedPis.length === 0 && (
                          <p className="mt-1 text-[11px] text-slate-500">
                            Tip: pull or enter the first PI above first, then attach the next PI here.
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  {multiMode && multi && (
                    <div className="mt-3 rounded-lg border border-blue-200 bg-white p-3 space-y-2" data-testid="multi-pi-allocations">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-bold uppercase tracking-wide text-slate-700">
                          Combined payment — {attachedPis.length} PIs ({attachedPis.map((p) => '#' + p.piNumber).join(', ')})
                        </div>
                        <button
                          type="button"
                          onClick={autoSplitNow}
                          className="rounded-md bg-amber-400 hover:bg-amber-500 text-slate-900 font-semibold px-3 py-1 text-xs"
                        >
                          Auto-split
                        </button>
                      </div>

                      {/* Desktop table */}
                      <div className="hidden sm:block overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead className="bg-slate-100 text-slate-700">
                            <tr>
                              <th className="p-1.5 text-left">PI #</th>
                              <th className="p-1.5 text-left">Client</th>
                              <th className="p-1.5 text-left">Category</th>
                              <th className="p-1.5 text-right">PI Total</th>
                              <th className="p-1.5 text-right">Already Paid</th>
                              <th className="p-1.5 text-right">Remaining</th>
                              <th className="p-1.5 text-right">Amount Applied (₦)</th>
                              <th className="p-1.5"></th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {attachedPis.map((p) => (
                              <tr key={p.invoiceId}>
                                <td className="p-1.5 font-semibold whitespace-nowrap">#{p.piNumber}</td>
                                <td className="p-1.5">{p.customerName}</td>
                                <td className="p-1.5">{p.categoryName || '—'}</td>
                                <td className="p-1.5 text-right tabular-nums whitespace-nowrap">{naira(p.piTotal)}</td>
                                <td className="p-1.5 text-right tabular-nums whitespace-nowrap">{naira(p.alreadyPaid)}</td>
                                <td className="p-1.5 text-right tabular-nums whitespace-nowrap">{naira(piRemaining(p))}</td>
                                <td className="p-1.5 text-right">
                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    value={p.amountApplied}
                                    onChange={(e) => setApplied(p.invoiceId, e.target.value)}
                                    aria-label={'Amount applied to PI #' + p.piNumber}
                                    className="w-28 rounded-md border border-slate-300 px-2 py-1 text-right text-xs"
                                  />
                                </td>
                                <td className="p-1.5 text-right">
                                  <button
                                    type="button"
                                    onClick={() => removeAttachedPi(p.invoiceId)}
                                    className="rounded-md border border-red-300 text-red-700 hover:bg-red-50 px-2 py-1 text-xs font-medium"
                                  >
                                    ✕ Remove
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      {/* Mobile cards */}
                      <div className="sm:hidden space-y-2">
                        {attachedPis.map((p) => (
                          <div key={p.invoiceId} className="rounded-lg border border-slate-200 p-2.5 text-xs space-y-1.5">
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <div className="font-bold text-sm text-slate-900">PI #{p.piNumber}</div>
                                <div className="text-slate-600">
                                  {p.customerName}
                                  {p.categoryName ? ' · ' + p.categoryName : ''}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => removeAttachedPi(p.invoiceId)}
                                className="rounded-md border border-red-300 text-red-700 hover:bg-red-50 px-2 py-1 text-xs font-medium whitespace-nowrap"
                              >
                                ✕ Remove
                              </button>
                            </div>
                            <div className="grid grid-cols-3 gap-1">
                              <div>
                                <div className="text-[10px] uppercase text-slate-500">PI Total</div>
                                <div className="tabular-nums font-semibold">{naira(p.piTotal)}</div>
                              </div>
                              <div>
                                <div className="text-[10px] uppercase text-slate-500">Already Paid</div>
                                <div className="tabular-nums">{naira(p.alreadyPaid)}</div>
                              </div>
                              <div>
                                <div className="text-[10px] uppercase text-slate-500">Remaining</div>
                                <div className="tabular-nums">{naira(piRemaining(p))}</div>
                              </div>
                            </div>
                            <label className="block">
                              <span className="block text-[11px] font-medium text-slate-600 mb-0.5">Amount Applied (₦)</span>
                              <input
                                type="text"
                                inputMode="decimal"
                                value={p.amountApplied}
                                onChange={(e) => setApplied(p.invoiceId, e.target.value)}
                                className={inputCls}
                              />
                            </label>
                          </div>
                        ))}
                      </div>

                      <div
                        className={
                          'rounded-md px-3 py-2 text-xs font-semibold ' +
                          (multi.balanced
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : 'bg-amber-50 text-amber-800 border border-amber-200')
                        }
                      >
                        {multi.paidNow <= 0
                          ? 'Enter the Amount Paid — This Receipt to split it across the PIs.'
                          : multi.balanced
                            ? 'Split matches the amount paid (' + naira(multi.paidNow) + ').'
                            : multi.applied.some((a) => a <= 0) && Math.abs(multi.left) <= 0.01
                              ? 'Each attached PI needs an amount applied greater than zero (remove a PI that gets nothing).'
                              : multi.left > 0
                                ? naira(multi.left) + ' left to allocate'
                                : naira(-multi.left) + ' over-allocated'}
                        <span className="block font-normal text-slate-600 mt-0.5">
                          Combined PI total {naira(multi.totalOrder)} · already paid {naira(multi.prevAll)} · balance after this receipt{' '}
                          {naira(multi.balance)} ({multi.status})
                        </span>
                      </div>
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
                    <input type="text" inputMode="decimal" required readOnly={multiMode} value={multiMode && multi ? String(multi.totalOrder) : form.totalOrderAmount} onChange={(e) => set('totalOrderAmount', e.target.value)} className={inputCls + (multiMode ? ' bg-slate-100' : '')} />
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
                      readOnly={multiMode}
                      value={multiMode && multi ? String(multi.paidToDate) : form.totalPaidToDate}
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

                </div>

                {/* Pinned footer */}
                <div className="shrink-0 border-t border-slate-200 bg-white px-4 py-3 sm:px-5 flex items-center justify-end gap-2">
                  <button type="button" onClick={() => setFormOpen(false)} className="rounded-lg border border-slate-300 hover:bg-slate-50 font-semibold px-4 py-2 text-sm">
                    Cancel
                  </button>
                  <button type="submit" disabled={saving || (multiMode && !!multi && !multi.balanced)} className="rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold px-4 py-2 text-sm">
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
          <div className="bg-white rounded-xl shadow-xl max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain w-full max-w-md p-5 space-y-3">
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
