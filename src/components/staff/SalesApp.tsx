'use client'

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { COMPANY, formatDisplayDate } from '@/lib/staff/constants'
import type { DepositRow, SafeStaffUser } from '@/lib/staff/db'
import { ERR_SOURCE_REQUIRED_MSG, ERR_SUPPLIED_REQUIRED_MSG } from '@/lib/staff/sales-supplied-dedupe'
import {
  SALES_LISTS,
  computeSaleFigures,
  derivePaymentState,
  isPaymentStatus,
  lookupSalesListPrice,
  type PaymentState,
  type SalesCategory,
} from '@/lib/staff/sales'

type TabKey = SalesCategory | 'all'

interface Sale {
  id: string
  category: SalesCategory
  sale_date: string | null
  pi_number: string | null
  invoice_id: string | null
  customer_name: string | null
  customer_phone: string | null
  supplier: string | null
  product_or_item: string | null
  colour: string | null
  grade: string | null
  source: string | null
  supplied?: string | null
  qty: number | null
  list_price: number | null
  discount: number
  unit_price: number | null
  amount: number | null
  amount_paid: number
  balance: number | null
  paid_by: string | null
  status: string | null
  sold_by: string | null
  note: string | null
  is_voided: number
  void_reason: string | null
  import_source: string | null
  import_notes: string | null
  created_by_username: string | null
  updated_by_username: string | null
  created_at: string
  updated_at: string
  payment_state: PaymentState
}

interface Summary {
  count: number
  totalAmount: number
  totalPaid: number
  totalBalance: number
  outstanding: number
  byPaymentState: Record<string, number>
  voidedCount: number
}

interface HistoryEntry {
  id: string
  action: string
  actor_username: string
  changes_json: string | null
  created_at: string
}

interface PiInvoice {
  id: string
  invoice_number: number
  category_key: string
  category_label?: string
  issue_date: string
  customer_name: string
  customer_phone: string
  prepared_by: string
  colour: string
  gauge: string
  total_cost: number
  status: string
  items: Array<{
    id: string
    item_name: string
    quantity: number
    unit: string
    unit_price: number
    amount: number
    list_unit_price: number | null
  }>
}

const TABS: Array<{ key: TabKey; label: string }> = [
  { key: 'stone', label: 'Stone Sales' },
  { key: 'aluminium', label: 'Aluminium Sales' },
  { key: 'gutter', label: 'Gutter Sales' },
  { key: 'aluzinc', label: 'Alu Zinc Sales' },
  { key: 'all', label: 'All Sales' },
]

const CATEGORY_LABEL: Record<SalesCategory, string> = {
  stone: 'Stone',
  aluminium: 'Aluminium',
  gutter: 'Gutter',
  aluzinc: 'Alu Zinc',
}

function naira(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return '—'
  const v = Number(n)
  const abs = Math.abs(v)
  const s = abs.toLocaleString('en-NG', { maximumFractionDigits: 2 })
  return (v < 0 ? '-₦' : '₦') + s
}

function numText(n: number | null | undefined): string {
  if (n === null || n === undefined) return ''
  return String(n)
}

function lagosStamp(utc: string | null | undefined): string {
  if (!utc) return ''
  const d = new Date(utc.includes('T') ? utc : utc.replace(' ', 'T') + 'Z')
  if (Number.isNaN(d.getTime())) return utc
  return d.toLocaleString('en-GB', {
    timeZone: 'Africa/Lagos',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function paymentBadgeClass(state: PaymentState): string {
  if (state === 'Paid') return 'bg-emerald-100 text-emerald-800 border-emerald-300'
  if (state === 'Part Paid') return 'bg-amber-100 text-amber-800 border-amber-300'
  return 'bg-red-100 text-red-800 border-red-300'
}

function categoryFromInvoice(key: string): SalesCategory {
  if (key === 'aluminium') return 'aluminium'
  if (key === 'water-collector') return 'gutter'
  if (key === 'alu-zinc') return 'aluzinc'
  return 'stone'
}

function guessCategoryFromName(name: string): SalesCategory | null {
  const n = name.trim().toLowerCase()
  if (!n) return null
  if (/alu[\s-]*zinc/.test(n)) return 'aluzinc'
  if ((SALES_LISTS.GutterItems as readonly string[]).some((g) => n.includes(g.toLowerCase()))) return 'gutter'
  if ((SALES_LISTS.AluProducts as readonly string[]).some((g) => n.includes(g.toLowerCase()))) return 'aluminium'
  if ((SALES_LISTS.StoneProducts as readonly string[]).some((g) => n.includes(g.toLowerCase()))) return 'stone'
  if (/gutter|nail|sealant|screw|gum|wire|hanger|clip/.test(n)) return 'gutter'
  if (/longspan|step|metro|alumin/.test(n)) return 'aluminium'
  return null
}

function matchFromList(name: string, list: readonly string[]): string | null {
  const n = name.trim().toLowerCase()
  let best: string | null = null
  for (const item of list) {
    if (n.includes(item.toLowerCase()) && (!best || item.length > best.length)) best = item
  }
  return best
}

function matchGrade(text: string, list: readonly string[]): string | null {
  const n = text.toLowerCase()
  let best: string | null = null
  for (const g of list) {
    if (n.includes(g.toLowerCase()) && (!best || g.length > best.length)) best = g
  }
  return best
}

export const ALU_ZINC_PRODUCT = 'Alu Zinc'
export const ALU_ZINC_GAUGE = '0.20mm'
export const ALU_ZINC_COLOURS = ['Black', 'Nut Brown', 'Beige'] as const

/** Colour of an Alu Zinc PI line, e.g. "Alu Zinc 0.20mm - Nut Brown" -> "Nut Brown". */
function aluZincColour(itemName: string, invoiceColour: string | null | undefined): string {
  const n = (itemName || '').toLowerCase()
  for (const c of ALU_ZINC_COLOURS) if (n.includes(c.toLowerCase())) return c
  const m = /\balu[\s-]*zinc\b.*?[-–:]\s*([a-z][a-z ]*)$/i.exec((itemName || '').trim())
  if (m && m[1].trim()) return m[1].trim().replace(/\b\w/g, (ch) => ch.toUpperCase())
  const ic = (invoiceColour || '').trim()
  return ic && ic.toLowerCase() !== 'unspecified' ? ic : 'Black'
}

// ---------------------------------------------------------------- form model

interface LineForm {
  key: string
  product: string
  colour: string
  grade: string
  supplied: '' | 'Yes' | 'No'
  source: string
  supplier: string
  qty: string
  listPrice: string
  listPriceTouched: boolean
  discount: string
  unitPrice: string
  unitManual: boolean
  amount: string
  amountManual: boolean
  amountPaid: string
  paidBy: string
  status: string
  statusTouched: boolean
  note: string
}

interface HeaderForm {
  category: SalesCategory
  saleDate: string
  piNumber: string
  invoiceId: string | null
  customerName: string
  customerPhone: string
  soldBy: string
}

function todayLagos(): string {
  return new Date(Date.now() + 3600_000).toISOString().slice(0, 10)
}

let lineSeq = 0
function blankLine(category: SalesCategory): LineForm {
  lineSeq++
  return {
    key: 'l' + lineSeq,
    product: category === 'aluzinc' ? ALU_ZINC_PRODUCT : '',
    colour: category === 'stone' || category === 'aluzinc' ? 'Black' : category === 'aluminium' ? 'T/Black' : '',
    grade: category === 'aluzinc' ? ALU_ZINC_GAUGE : '',
    supplied: '',
    source: '',
    supplier: '',
    qty: '',
    listPrice: '',
    listPriceTouched: false,
    discount: '',
    unitPrice: '',
    unitManual: false,
    amount: '',
    amountManual: false,
    amountPaid: '',
    paidBy: '',
    status: '',
    statusTouched: false,
    note: '',
  }
}

function toNum(s: string): number | null {
  if (s === null || s === undefined) return null
  const t = String(s).replace(/,/g, '').trim()
  if (t === '') return null
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}

function lineFigures(line: LineForm) {
  return computeSaleFigures({
    listPrice: toNum(line.listPrice),
    discount: toNum(line.discount),
    qty: toNum(line.qty),
    amountPaid: toNum(line.amountPaid),
    unitPriceOverride: line.unitManual ? toNum(line.unitPrice) : null,
    amountOverride: line.amountManual ? toNum(line.amount) : null,
  })
}

function withAutoPrice(line: LineForm, category: SalesCategory): LineForm {
  if (line.listPriceTouched) return line
  const p = lookupSalesListPrice(category, line.product, line.grade, line.colour)
  return { ...line, listPrice: p === null ? '' : String(p) }
}

// ---------------------------------------------------------------- component

export default function SalesApp({ initialUser }: { initialUser: SafeStaffUser }) {
  const user = initialUser
  const isAdmin = user.role === 'admin'

  const [tab, setTab] = useState<TabKey>('stone')
  const [sales, setSales] = useState<Sale[]>([])
  const [summary, setSummary] = useState<Summary | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [soldBy, setSoldBy] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [includeVoided, setIncludeVoided] = useState(false)

  // record / edit modal
  const [editorOpen, setEditorOpen] = useState(false)
  const [editing, setEditing] = useState<Sale | null>(null)
  const [fromDepositId, setFromDepositId] = useState<string | null>(null)
  const [header, setHeader] = useState<HeaderForm>({
    category: 'stone',
    saleDate: todayLagos(),
    piNumber: '',
    invoiceId: null,
    customerName: '',
    customerPhone: '',
    soldBy: user.displayName,
  })
  const [lines, setLines] = useState<LineForm[]>([blankLine('stone')])
  const [saving, setSaving] = useState(false)
  const [editorError, setEditorError] = useState<string | null>(null)

  // PI lookup
  const [piQuery, setPiQuery] = useState('')
  const [piResults, setPiResults] = useState<PiInvoice[] | null>(null)
  const [piExisting, setPiExisting] = useState<number>(0)
  const [piLoading, setPiLoading] = useState(false)

  // history + void
  const [historyFor, setHistoryFor] = useState<Sale | null>(null)
  const [history, setHistory] = useState<HistoryEntry[]>([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const [voiding, setVoiding] = useState<Sale | null>(null)
  const [voidReason, setVoidReason] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const sp = new URLSearchParams()
      if (tab !== 'all') sp.set('category', tab)
      if (q.trim()) sp.set('q', q.trim())
      if (status) sp.set('status', status)
      if (soldBy) sp.set('soldBy', soldBy)
      if (from) sp.set('from', from)
      if (to) sp.set('to', to)
      if (includeVoided) sp.set('includeVoided', '1')
      const res = await fetch('/api/staff/sales/?' + sp.toString(), { cache: 'no-store' })
      const json = (await res.json()) as { sales?: Sale[]; summary?: Summary; error?: string }
      if (!res.ok) {
        setError(json.error || 'Failed to load sales')
      } else {
        setSales(json.sales || [])
        setSummary(json.summary || null)
      }
    } catch {
      setError('Network error loading sales')
    } finally {
      setLoading(false)
    }
  }, [tab, q, status, soldBy, from, to, includeVoided])

  useEffect(() => {
    const t = setTimeout(load, 200)
    return () => clearTimeout(t)
  }, [load])

  // ------------------------------------------------ PI lookup
  const lookupPi = useCallback(async (number: string) => {
    setPiLoading(true)
    try {
      const res = await fetch('/api/staff/sales/pi-lookup/?number=' + encodeURIComponent(number.trim()), {
        cache: 'no-store',
      })
      const json = (await res.json()) as {
        invoices?: PiInvoice[]
        existingSales?: unknown[]
        error?: string
      }
      if (res.ok) {
        setPiResults(json.invoices || [])
        setPiExisting((json.existingSales || []).length)
      } else {
        setEditorError(json.error || 'Could not look up proforma invoices')
      }
    } catch {
      setEditorError('Network error looking up proforma invoices')
    } finally {
      setPiLoading(false)
    }
  }, [])

  function openNew(category: SalesCategory, prefillPi?: string) {
    setEditing(null)
    setFromDepositId(null)
    setEditorError(null)
    setHeader({
      category,
      saleDate: todayLagos(),
      piNumber: prefillPi || '',
      invoiceId: null,
      customerName: '',
      customerPhone: '',
      soldBy: user.displayName,
    })
    setLines([blankLine(category)])
    setPiResults(null)
    setPiExisting(0)
    setPiQuery(prefillPi || '')
    setEditorOpen(true)
    if (prefillPi) lookupPi(prefillPi)
  }

  // Lock background page scroll while the Record / Edit Sale popup is open (mobile Safari/Chrome).
  useEffect(() => {
    if (!editorOpen || typeof document === 'undefined') return
    const prevBody = document.body.style.overflow
    const prevHtml = document.documentElement.style.overflow
    document.body.style.overflow = 'hidden'
    document.documentElement.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prevBody
      document.documentElement.style.overflow = prevHtml
    }
  }, [editorOpen])

  // Open from /staff/sales/?fromPi=<invoice_number> or /staff/sales/?fromDeposit=<deposit_id>
  useEffect(() => {
    if (typeof window === 'undefined') return
    const sp = new URLSearchParams(window.location.search)
    const fromPi = (sp.get('fromPi') || '').trim()
    const fromDeposit = (sp.get('fromDeposit') || '').trim()
    if (fromDeposit) {
      window.history.replaceState(null, '', window.location.pathname)
      ;(async () => {
        try {
          const res = await fetch('/api/staff/deposits/' + encodeURIComponent(fromDeposit) + '/', { cache: 'no-store' })
          const json = (await res.json()) as { deposit?: DepositRow; error?: string }
          if (!res.ok || !json.deposit) {
            setError(json.error || 'Could not load deposit to mark supplied')
            return
          }
          const d = json.deposit
          const cat: SalesCategory =
            d.sale_category === 'stone' || d.sale_category === 'aluminium' || d.sale_category === 'gutter' || d.sale_category === 'aluzinc'
              ? d.sale_category
              : 'stone'
          setEditing(null)
          setFromDepositId(d.id)
          setEditorError(null)
          setHeader({
            category: cat,
            saleDate: todayLagos(),
            piNumber: d.invoice_number_text && d.invoice_number_text !== 'N/A' ? d.invoice_number_text : '',
            invoiceId: d.invoice_id || null,
            customerName: d.client_name || '',
            customerPhone: d.customer_phone || '',
            soldBy: d.sold_by || user.displayName,
          })
          const prefillLine: LineForm = {
            ...blankLine(cat),
            product: d.product_or_item || '',
            colour: d.colour || '',
            grade: d.grade || '',
            supplied: 'Yes',
            source: '',
            qty: d.qty !== null && d.qty !== undefined ? String(d.qty) : '',
            listPrice: d.unit_price !== null && d.unit_price !== undefined ? String(d.unit_price) : '',
            listPriceTouched: d.unit_price !== null && d.unit_price !== undefined,
            amount: d.total_cost ? String(d.total_cost) : '',
            amountManual: !d.qty && Boolean(d.total_cost),
            amountPaid: d.amount_paid ? String(d.amount_paid) : '',
            note: d.notes || '',
          }
          setLines([prefillLine])
          setPiResults(null)
          setPiExisting(0)
          setPiQuery(d.invoice_number_text && d.invoice_number_text !== 'N/A' ? d.invoice_number_text : '')
          setEditorOpen(true)
        } catch {
          setError('Network error loading deposit')
        }
      })()
      return
    }
    if (fromPi) {
      openNew('stone', fromPi)
      window.history.replaceState(null, '', window.location.pathname)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function openEdit(sale: Sale) {
    setEditing(sale)
    setFromDepositId(null)
    setEditorError(null)
    setHeader({
      category: sale.category,
      saleDate: sale.sale_date || todayLagos(),
      piNumber: sale.pi_number || '',
      invoiceId: sale.invoice_id,
      customerName: sale.customer_name || '',
      customerPhone: sale.customer_phone || '',
      soldBy: sale.sold_by || '',
    })
    const auto = computeSaleFigures({
      listPrice: sale.list_price,
      discount: sale.discount,
      qty: sale.qty,
      amountPaid: sale.amount_paid,
    })
    const unitManual =
      sale.unit_price !== null && (auto.unitPrice === null || Math.abs(sale.unit_price - auto.unitPrice) > 0.005)
    const autoAmt = sale.qty !== null && sale.unit_price !== null ? sale.qty * sale.unit_price : null
    const amountManual = sale.amount !== null && (autoAmt === null || Math.abs(sale.amount - autoAmt) > 0.005)
    setLines([
      {
        key: 'edit',
        product: sale.product_or_item || '',
        colour: sale.colour || '',
        grade: sale.grade || '',
        supplied: sale.supplied === 'No' ? 'No' : 'Yes',
        source: sale.source || '',
        supplier: sale.supplier || '',
        qty: numText(sale.qty),
        listPrice: numText(sale.list_price),
        listPriceTouched: true,
        discount: sale.discount ? String(sale.discount) : '',
        unitPrice: numText(sale.unit_price),
        unitManual,
        amount: numText(sale.amount),
        amountManual,
        amountPaid: numText(sale.amount_paid),
        paidBy: sale.paid_by || '',
        status: sale.status || '',
        statusTouched: true,
        note: sale.note || '',
      },
    ])
    setPiResults(null)
    setPiExisting(0)
    setPiQuery(sale.pi_number || '')
    setEditorOpen(true)
  }

  function applyPi(inv: PiInvoice, allLines: boolean) {
    const cat = categoryFromInvoice(inv.category_key)
    setHeader((h) => ({
      ...h,
      category: editing ? h.category : cat,
      piNumber: String(inv.invoice_number),
      invoiceId: inv.id,
      customerName: inv.customer_name || h.customerName,
      customerPhone: inv.customer_phone || h.customerPhone,
      soldBy: inv.prepared_by || h.soldBy,
    }))
    const useCat = editing ? header.category : cat
    const items = allLines ? inv.items : inv.items.slice(0, 1)
    const newLines = items.map((it) => {
      if (useCat === 'aluzinc' || inv.category_key === 'alu-zinc') {
        // Alu Zinc PI line "Alu Zinc 0.20mm - <Colour>" -> Product "Alu Zinc", Colour, Gauge "0.20mm",
        // Source "From store", so the sale matches its Alu Zinc SKU (AZ-01/02/03) and deducts live.
        const colour = aluZincColour(it.item_name, inv.colour)
        const looked = lookupSalesListPrice('aluzinc', ALU_ZINC_PRODUCT, ALU_ZINC_GAUGE, colour)
        const line: LineForm = {
          ...blankLine('aluzinc'),
          product: ALU_ZINC_PRODUCT,
          grade: ALU_ZINC_GAUGE,
          colour,
          source: 'From store',
          qty: String(it.quantity),
          listPrice: looked !== null ? String(looked) : it.list_unit_price !== null ? String(it.list_unit_price) : String(it.unit_price),
          listPriceTouched: true,
        }
        const lp = toNum(line.listPrice)
        if (lp !== null && it.unit_price < lp) line.discount = String(Math.round((lp - it.unit_price) * 100) / 100)
        if (lp !== null && it.unit_price > lp) {
          line.unitManual = true
          line.unitPrice = String(it.unit_price)
        }
        return line
      }
      const lineCat = guessCategoryFromName(it.item_name) || useCat
      const list =
        lineCat === 'gutter'
          ? SALES_LISTS.GutterItems
          : lineCat === 'aluminium'
            ? SALES_LISTS.AluProducts
            : SALES_LISTS.StoneProducts
      const product = matchFromList(it.item_name, list) || it.item_name
      const gradeList = lineCat === 'aluminium' ? SALES_LISTS.AluGrades : SALES_LISTS.StoneGrades
      const grade =
        lineCat === 'gutter'
          ? ''
          : matchGrade(it.item_name + ' ' + (inv.gauge || ''), gradeList) || ''
      const colourList =
        lineCat === 'gutter' ? SALES_LISTS.GutterColour : lineCat === 'aluminium' ? SALES_LISTS.AluColours : SALES_LISTS.StoneColours
      const colour = matchFromList(it.item_name, colourList) || matchFromList(inv.colour || '', colourList) || ''
      const looked = lookupSalesListPrice(lineCat, product, grade, colour)
      const line: LineForm = {
        ...blankLine(lineCat),
        product,
        grade: grade || '',
        colour,
        qty: String(it.quantity),
        listPrice: looked !== null ? String(looked) : it.list_unit_price !== null ? String(it.list_unit_price) : String(it.unit_price),
        listPriceTouched: true,
      }
      // If the PI billed a lower (negotiated) rate, carry the difference as a per-unit discount
      const lp = toNum(line.listPrice)
      if (lp !== null && it.unit_price < lp) line.discount = String(Math.round((lp - it.unit_price) * 100) / 100)
      if (lp !== null && it.unit_price > lp) {
        line.unitManual = true
        line.unitPrice = String(it.unit_price)
      }
      return line
    })
    if (newLines.length > 0) {
      setLines(editing ? [newLines[0]] : newLines)
    } else {
      setLines([blankLine(useCat)])
    }
    setPiResults(null)
  }

  function changeEditorCategory(cat: SalesCategory) {
    setHeader((h) => ({ ...h, category: cat }))
    setLines((ls) => ls.map((l) => withAutoPrice({ ...l, product: '', grade: '' }, cat)))
  }

  function updateLine(key: string, patch: Partial<LineForm>, reprice = false) {
    setLines((ls) =>
      ls.map((l) => {
        if (l.key !== key) return l
        let next = { ...l, ...patch }
        if (reprice) next = withAutoPrice(next, header.category)
        return next
      })
    )
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault()
    setEditorError(null)

    // Client-side validation for Supplied and Source on every line
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i]
      const prefix = lines.length > 1 ? `Line #${i + 1}: ` : ''
      if (l.supplied !== 'Yes' && l.supplied !== 'No') {
        setEditorError(prefix + ERR_SUPPLIED_REQUIRED_MSG)
        return
      }
      if (l.supplied === 'Yes' && l.source !== 'From store' && l.source !== 'Bought in') {
        setEditorError(prefix + ERR_SOURCE_REQUIRED_MSG)
        return
      }
    }

    setSaving(true)
    try {
      const payloadLines = lines.map((l) => {
        const f = lineFigures(l)
        const statusValue = l.statusTouched ? l.status : f.paymentState
        return {
          category: header.category,
          sale_date: header.saleDate,
          pi_number: header.piNumber,
          invoice_id: header.invoiceId,
          customer_name: header.customerName,
          customer_phone: header.customerPhone,
          sold_by: header.soldBy,
          supplier: l.supplier,
          product_or_item: l.product,
          colour: l.colour,
          grade: l.grade,
          supplied: l.supplied,
          source: l.supplied === 'Yes' ? l.source : '',
          qty: toNum(l.qty),
          list_price: toNum(l.listPrice),
          discount: toNum(l.discount) ?? 0,
          unit_price: l.unitManual ? toNum(l.unitPrice) : undefined,
          unitPriceManual: l.unitManual,
          amount: l.amountManual ? toNum(l.amount) : undefined,
          amountManual: l.amountManual,
          amount_paid: toNum(l.amountPaid) ?? 0,
          paid_by: l.paidBy,
          status: statusValue,
          note: l.note,
        }
      })
      let res: Response
      if (editing) {
        res = await fetch('/api/staff/sales/' + editing.id + '/', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payloadLines[0]),
        })
      } else {
        res = await fetch('/api/staff/sales/', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sales: payloadLines,
            ...(fromDepositId ? { fromDepositId } : {}),
          }),
        })
      }
      const json = (await res.json()) as {
        error?: string
        sales?: Sale[]
        deposits?: DepositRow[]
        linkedDepositIds?: string[]
        unchanged?: boolean
      }
      if (!res.ok) {
        setEditorError(json.error || 'Could not save sale')
        return
      }
      setEditorOpen(false)
      setFromDepositId(null)
      if (editing) {
        setNotice(json.unchanged ? 'No changes to save.' : 'Sale record updated.')
      } else {
        const sCount = json.sales?.length ?? 0
        const dCount = json.deposits?.length ?? 0
        const linkedCount = json.linkedDepositIds?.length ?? 0
        if (sCount > 0 && dCount > 0) {
          setNotice(
            `${sCount} supplied line${sCount === 1 ? '' : 's'} saved to Sales and ${dCount} unsupplied line${dCount === 1 ? '' : 's'} logged to Deposits only.`
          )
        } else if (dCount > 0) {
          setNotice(
            `${dCount} unsupplied line${dCount === 1 ? '' : 's'} logged to Deposits only (no warehouse stock deducted).`
          )
        } else if (linkedCount > 0) {
          setNotice(
            `${sCount > 1 ? sCount + ' sale lines recorded' : 'Sale recorded'} and ${linkedCount} pending deposit${linkedCount === 1 ? '' : 's'} marked Supplied.`
          )
        } else {
          setNotice(sCount > 1 ? sCount + ' sale lines recorded.' : 'Sale recorded.')
        }
      }
      if (!editing && (json.sales?.length ?? 0) > 0 && header.category !== tab && tab !== 'all') setTab(header.category)
      else load()
    } catch {
      setEditorError('Network error saving sale')
    } finally {
      setSaving(false)
    }
  }

  async function openHistory(sale: Sale) {
    setHistoryFor(sale)
    setHistory([])
    setHistoryLoading(true)
    try {
      const res = await fetch('/api/staff/sales/' + sale.id + '/', { cache: 'no-store' })
      const json = (await res.json()) as { history?: HistoryEntry[] }
      if (res.ok) setHistory(json.history || [])
    } finally {
      setHistoryLoading(false)
    }
  }

  async function handleVoid() {
    if (!voiding || !voidReason.trim()) return
    const res = await fetch('/api/staff/sales/' + voiding.id + '/void/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: voidReason.trim() }),
    })
    const json = (await res.json()) as { error?: string }
    if (!res.ok) {
      setError(json.error || 'Could not void sale record')
    } else {
      setNotice('Sale record voided.')
    }
    setVoiding(null)
    setVoidReason('')
    load()
  }

  async function handleRestore(sale: Sale) {
    const res = await fetch('/api/staff/sales/' + sale.id + '/void/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ restore: true }),
    })
    const json = (await res.json()) as { error?: string }
    if (!res.ok) setError(json.error || 'Could not restore sale record')
    else setNotice('Sale record restored.')
    load()
  }

  async function handleLogout() {
    await fetch('/api/staff/auth/logout/', { method: 'POST' })
    window.location.href = '/staff/login/'
  }

  const exportHref = useMemo(() => {
    const sp = new URLSearchParams()
    if (tab !== 'all') sp.set('category', tab)
    if (from) sp.set('from', from)
    if (to) sp.set('to', to)
    if (includeVoided) sp.set('includeVoided', '1')
    return '/api/staff/sales/export/?' + sp.toString()
  }, [tab, from, to, includeVoided])

  const statusOptions = [...SALES_LISTS.StatusList, 'Not Delivered']
  const soldByOptions = Array.from(new Set<string>([...SALES_LISTS.SoldByList, 'Folake', 'Jennifer']))
  const showCategoryCol = tab === 'all'
  const activeCat: SalesCategory | null = tab === 'all' ? null : tab

  const productList = (cat: SalesCategory) =>
    cat === 'gutter' ? SALES_LISTS.GutterItems : cat === 'aluminium' ? SALES_LISTS.AluProducts : cat === 'aluzinc' ? ([ALU_ZINC_PRODUCT] as readonly string[]) : SALES_LISTS.StoneProducts
  const colourList = (cat: SalesCategory) =>
    cat === 'gutter' ? SALES_LISTS.GutterColour : cat === 'aluminium' ? SALES_LISTS.AluColours : cat === 'aluzinc' ? (ALU_ZINC_COLOURS as readonly string[]) : SALES_LISTS.StoneColours
  const gradeList = (cat: SalesCategory) => (cat === 'aluminium' ? SALES_LISTS.AluGrades : cat === 'aluzinc' ? ([ALU_ZINC_GAUGE] as readonly string[]) : SALES_LISTS.StoneGrades)

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="bg-[#004aad] text-white shadow-sm">
        <div className="max-w-7xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={COMPANY.logoPath} alt="Ideal Roofing System" className="h-10 w-auto rounded-sm" />
            <div>
              <div className="font-bold text-sm sm:text-base leading-tight">Ideal Roofing System — Staff Portal</div>
              <div className="text-xs text-blue-100">Sales Records</div>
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
              Sales
            </span>
            {isAdmin && (
              <Link
                href="/staff/stock/"
                className="px-4 py-3 text-sm font-semibold whitespace-nowrap border-b-2 border-transparent text-slate-600 hover:text-slate-900"
              >
                Stock
              </Link>
            )}
            <Link
              href="/staff/stock-in/"
              className="px-4 py-3 text-sm font-semibold whitespace-nowrap border-b-2 border-transparent text-slate-600 hover:text-slate-900"
            >
              Stock-In
            </Link>
            <Link
              href="/staff/receipts/"
              className="px-4 py-3 text-sm font-semibold whitespace-nowrap border-b-2 border-transparent text-slate-600 hover:text-slate-900"
            >
              Receipts
            </Link>
          </div>
        </nav>
      </header>

      <main className="max-w-7xl w-full mx-auto px-4 py-6 flex-1 space-y-4">
        {/* Category tabs */}
        <div className="flex flex-wrap gap-2">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={
                'rounded-full px-4 py-2 text-sm font-semibold border transition ' +
                (tab === t.key
                  ? 'bg-[#004aad] text-white border-[#004aad]'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50')
              }
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* KPI strip */}
        <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-3">
          {[
            { label: 'Sales Lines', value: summary ? String(summary.count) : '—', cls: '' },
            { label: 'Total Sales', value: summary ? naira(summary.totalAmount) : '—', cls: '' },
            { label: 'Total Paid', value: summary ? naira(summary.totalPaid) : '—', cls: '' },
            { label: 'Balance (Paid − Sales)', value: summary ? naira(summary.totalBalance) : '—', cls: '' },
            { label: 'Paid', value: summary ? String(summary.byPaymentState['Paid'] ?? 0) : '—', cls: 'text-emerald-700' },
            { label: 'Part Paid', value: summary ? String(summary.byPaymentState['Part Paid'] ?? 0) : '—', cls: 'text-amber-700' },
            { label: 'Unpaid', value: summary ? String(summary.byPaymentState['Unpaid'] ?? 0) : '—', cls: 'text-red-700' },
          ].map((k) => (
            <div key={k.label} className="bg-white rounded-xl border border-slate-200 p-3 shadow-sm">
              <div className="text-[11px] uppercase tracking-wide text-slate-500">{k.label}</div>
              <div className={'text-base sm:text-lg font-bold tabular-nums ' + (k.cls || 'text-slate-900')}>{k.value}</div>
            </div>
          ))}
        </div>
        {summary && summary.outstanding > 0 && (
          <div className="text-xs text-slate-600">
            Still owed by clients on these lines: <span className="font-semibold text-red-700">{naira(summary.outstanding)}</span>
          </div>
        )}

        {/* Filters */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex flex-wrap gap-3 items-end">
          <div className="flex-1 min-w-[200px]">
            <label className="block text-xs font-medium text-slate-600 mb-1">Search (Name, Phone, PI #, Item)</label>
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="e.g. customer name, 0803…, 378118"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Status</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
            >
              <option value="">All</option>
              {statusOptions.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Sold By</label>
            <select
              value={soldBy}
              onChange={(e) => setSoldBy(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
            >
              <option value="">All</option>
              {soldByOptions.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">From</label>
            <input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">To</label>
            <input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          {isAdmin && (
            <label className="flex items-center gap-2 text-xs text-slate-600 pb-2">
              <input type="checkbox" checked={includeVoided} onChange={(e) => setIncludeVoided(e.target.checked)} />
              Show voided
            </label>
          )}
          <a
            href={exportHref}
            className="rounded-lg border border-slate-300 hover:bg-slate-50 px-4 py-2 text-sm font-medium"
          >
            Export CSV
          </a>
          <button
            type="button"
            onClick={() => openNew(activeCat || 'stone')}
            className="rounded-lg bg-[#004aad] hover:bg-[#003b8a] text-white font-semibold px-4 py-2 text-sm"
          >
            + Record Sale
          </button>
        </div>

        {error && <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">{error}</div>}
        {notice && (
          <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm text-emerald-800 flex justify-between">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice(null)} className="text-xs underline">
              Dismiss
            </button>
          </div>
        )}

        {/* Table */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
          <table className="w-full text-xs sm:text-sm border-collapse min-w-[1200px]">
            <thead>
              <tr className="bg-slate-100 text-slate-700 text-[11px] uppercase">
                <th className="text-left p-2 border-b">Date</th>
                {showCategoryCol && <th className="text-left p-2 border-b">Type</th>}
                {activeCat !== 'gutter' && <th className="text-left p-2 border-b">Name</th>}
                {activeCat === 'gutter' && <th className="text-left p-2 border-b">PI Number</th>}
                {activeCat === 'gutter' && <th className="text-left p-2 border-b">Name</th>}
                <th className="text-left p-2 border-b">Phone</th>
                {activeCat !== 'gutter' && <th className="text-left p-2 border-b">PI Number</th>}
                {(activeCat === 'aluminium' || tab === 'all') && <th className="text-left p-2 border-b">Supplier</th>}
                <th className="text-left p-2 border-b">{activeCat === 'gutter' ? 'Item' : 'Product'}</th>
                <th className="text-left p-2 border-b">Colour</th>
                {activeCat !== 'gutter' && <th className="text-left p-2 border-b">Grade</th>}
                <th className="text-center p-2 border-b">Supplied</th>
                <th className="text-left p-2 border-b">Source</th>
                <th className="text-right p-2 border-b">Qty</th>
                <th className="text-right p-2 border-b">List Price</th>
                <th className="text-right p-2 border-b">Discount</th>
                <th className="text-right p-2 border-b">Unit Price</th>
                <th className="text-right p-2 border-b">Amount</th>
                <th className="text-right p-2 border-b">Amount Paid</th>
                <th className="text-right p-2 border-b">Balance</th>
                <th className="text-left p-2 border-b">Paid By</th>
                <th className="text-center p-2 border-b">Status</th>
                <th className="text-left p-2 border-b">Sold By</th>
                <th className="text-left p-2 border-b">Note</th>
                <th className="text-right p-2 border-b">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={24} className="p-6 text-center text-slate-500">
                    Loading sales…
                  </td>
                </tr>
              ) : sales.length === 0 ? (
                <tr>
                  <td colSpan={24} className="p-6 text-center text-slate-500">
                    No sales recorded yet for this view.
                  </td>
                </tr>
              ) : (
                sales.map((s) => {
                  const extraStatus = s.status && !isPaymentStatus(s.status) ? s.status : null
                  return (
                    <tr key={s.id} className={s.is_voided ? 'bg-slate-50 text-slate-400 line-through' : 'hover:bg-slate-50'}>
                      <td className="p-2 whitespace-nowrap">{formatDisplayDate(s.sale_date || '')}</td>
                      {showCategoryCol && <td className="p-2">{CATEGORY_LABEL[s.category]}</td>}
                      {activeCat !== 'gutter' && <td className="p-2">{s.customer_name || '—'}</td>}
                      {activeCat === 'gutter' && <td className="p-2">{s.pi_number || '—'}</td>}
                      {activeCat === 'gutter' && <td className="p-2">{s.customer_name || '—'}</td>}
                      <td className="p-2 whitespace-nowrap">{s.customer_phone || '—'}</td>
                      {activeCat !== 'gutter' && <td className="p-2">{s.pi_number || '—'}</td>}
                      {(activeCat === 'aluminium' || tab === 'all') && <td className="p-2">{s.supplier || ''}</td>}
                      <td className="p-2">{s.product_or_item || '—'}</td>
                      <td className="p-2">{s.colour || ''}</td>
                      {activeCat !== 'gutter' && <td className="p-2 whitespace-nowrap">{s.grade || ''}</td>}
                      <td className="p-2 text-center whitespace-nowrap">
                        {s.supplied === 'No' ? (
                          <span className="inline-block rounded-full bg-amber-100 text-amber-800 px-2 py-0.5 text-[11px] font-semibold">
                            No
                          </span>
                        ) : (
                          <span className="inline-block rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 text-[11px] font-semibold">
                            Supplied
                          </span>
                        )}
                      </td>
                      <td className="p-2 whitespace-nowrap">{s.source || '—'}</td>
                      <td className="p-2 text-right tabular-nums">{numText(s.qty) || '—'}</td>
                      <td className="p-2 text-right tabular-nums">{naira(s.list_price)}</td>
                      <td className="p-2 text-right tabular-nums">{s.discount ? naira(s.discount) : ''}</td>
                      <td className="p-2 text-right tabular-nums">{naira(s.unit_price)}</td>
                      <td className="p-2 text-right tabular-nums font-semibold">{naira(s.amount)}</td>
                      <td className="p-2 text-right tabular-nums">{naira(s.amount_paid)}</td>
                      <td
                        className={
                          'p-2 text-right tabular-nums ' + ((s.balance ?? 0) < 0 ? 'text-red-700 font-semibold' : '')
                        }
                      >
                        {naira(s.balance)}
                      </td>
                      <td className="p-2">{s.paid_by || ''}</td>
                      <td className="p-2 text-center whitespace-nowrap">
                        <span
                          className={
                            'inline-block rounded-full border px-2 py-0.5 text-[11px] font-semibold ' +
                            paymentBadgeClass(s.payment_state)
                          }
                        >
                          {s.payment_state}
                        </span>
                        {extraStatus && <div className="text-[10px] text-slate-500 mt-0.5">{extraStatus}</div>}
                        {s.is_voided ? <div className="text-[10px] text-red-600">VOIDED</div> : null}
                      </td>
                      <td className="p-2">{s.sold_by || ''}</td>
                      <td className="p-2 max-w-[220px] truncate" title={s.note || ''}>
                        {s.note || ''}
                      </td>
                      <td className="p-2 text-right whitespace-nowrap">
                        {!s.is_voided && (
                          <button
                            type="button"
                            onClick={() => openEdit(s)}
                            className="rounded-md border border-[#004aad] text-[#004aad] hover:bg-blue-50 px-2 py-1 text-xs font-semibold mr-1"
                          >
                            Edit / Update Payment
                          </button>
                        )}
                        {!s.is_voided && (s.payment_state === 'Paid' || s.payment_state === 'Part Paid') && (
                          <a
                            href={'/staff/receipts/?fromSale=' + encodeURIComponent(s.id)}
                            className="inline-block rounded-md border border-emerald-500 text-emerald-700 hover:bg-emerald-50 px-2 py-1 text-xs font-semibold mr-1"
                          >
                            Issue Receipt
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => openHistory(s)}
                          className="rounded-md border border-slate-300 hover:bg-slate-50 px-2 py-1 text-xs font-medium mr-1"
                        >
                          History
                        </button>
                        {isAdmin && !s.is_voided && (
                          <button
                            type="button"
                            onClick={() => {
                              setVoidReason('')
                              setVoiding(s)
                            }}
                            className="rounded-md border border-red-300 text-red-700 hover:bg-red-50 px-2 py-1 text-xs font-medium"
                          >
                            Void
                          </button>
                        )}
                        {isAdmin && s.is_voided ? (
                          <button
                            type="button"
                            onClick={() => handleRestore(s)}
                            className="rounded-md border border-emerald-300 text-emerald-700 hover:bg-emerald-50 px-2 py-1 text-xs font-medium"
                          >
                            Restore
                          </button>
                        ) : null}
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-slate-500">
          Balance = Amount Paid − Amount, as in the sales book: a negative balance means the client still owes. Selling
          prices only.
        </p>
      </main>

      {/* Record / Edit modal */}
      {editorOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-2 sm:p-4 overflow-hidden" data-modal="sales-editor">
          <form
            onSubmit={handleSave}
            className="bg-white rounded-xl max-w-4xl w-full max-h-[calc(100dvh-1rem)] sm:max-h-[calc(100dvh-2rem)] shadow-xl flex flex-col overflow-hidden"
          >
            {/* Pinned header */}
            <div className="shrink-0 flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 sm:px-5">
              <h3 className="text-base font-bold text-slate-900">
                {editing ? 'Edit Sale / Update Payment' : 'Record Sale'}
              </h3>
              <button type="button" onClick={() => setEditorOpen(false)} className="text-slate-500 text-sm">
                ✕
              </button>
            </div>

            {/* Scrollable body */}
            <div
              className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5 space-y-4"
              style={{ WebkitOverflowScrolling: 'touch' }}
              data-modal-body="sales-editor"
            >
            {editorError && (
              <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">{editorError}</div>
            )}

            {/* PI lookup */}
            <div className="rounded-lg border border-blue-200 bg-blue-50/60 p-3 space-y-2">
              <label className="block text-xs font-semibold text-slate-700">Pull from PI #</label>
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={piQuery}
                  onChange={(e) => setPiQuery(e.target.value)}
                  placeholder="Type a proforma invoice number, e.g. 38001"
                  className="flex-1 min-w-[180px] rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <button
                  type="button"
                  onClick={() => lookupPi(piQuery)}
                  className="rounded-lg border border-[#004aad] text-[#004aad] hover:bg-white px-3 py-2 text-sm font-semibold"
                >
                  {piLoading ? 'Looking…' : 'Find PI'}
                </button>
                <button
                  type="button"
                  onClick={() => lookupPi('')}
                  className="rounded-lg border border-slate-300 hover:bg-white px-3 py-2 text-sm"
                >
                  Recent PIs
                </button>
              </div>
              {piResults && (
                <div className="max-h-56 overflow-y-auto divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
                  {piResults.length === 0 && (
                    <div className="p-3 text-xs text-slate-500">
                      No proforma invoice found in the portal with that number. You can still type the PI number below.
                    </div>
                  )}
                  {piResults.map((inv) => (
                    <div key={inv.id} className="p-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div>
                        <span className="font-semibold">#{inv.invoice_number}</span> · {inv.category_label || inv.category_key} ·{' '}
                        {inv.customer_name} · {formatDisplayDate(inv.issue_date)} · {naira(inv.total_cost)} ·{' '}
                        {inv.items.length} line{inv.items.length === 1 ? '' : 's'}
                        {inv.status === 'void' && <span className="ml-1 text-red-600 font-semibold">VOID</span>}
                      </div>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          onClick={() => applyPi(inv, false)}
                          className="rounded-md border border-slate-300 hover:bg-slate-50 px-2 py-1 font-medium"
                        >
                          Use details
                        </button>
                        {!editing && inv.items.length > 0 && (
                          <button
                            type="button"
                            onClick={() => applyPi(inv, true)}
                            className="rounded-md bg-[#004aad] text-white hover:bg-[#003b8a] px-2 py-1 font-semibold"
                          >
                            Convert all {inv.items.length} items
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {piResults && piExisting > 0 && (
                <div className="text-xs text-amber-800">
                  {piExisting} sale line{piExisting === 1 ? ' is' : 's are'} already recorded against PI #{piQuery}.
                </div>
              )}
            </div>

            {/* Header fields */}
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Sales Type</label>
                <select
                  value={header.category}
                  onChange={(e) => changeEditorCategory(e.target.value as SalesCategory)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  <option value="stone">Stone Sales</option>
                  <option value="aluminium">Aluminium Sales</option>
                  <option value="gutter">Gutter Sales</option>
                  <option value="aluzinc">Alu Zinc Sales</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Date</label>
                <input
                  type="date"
                  required
                  value={header.saleDate}
                  onChange={(e) => setHeader({ ...header, saleDate: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">PI Number</label>
                <input
                  type="text"
                  value={header.piNumber}
                  onChange={(e) => setHeader({ ...header, piNumber: e.target.value, invoiceId: null })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Name</label>
                <input
                  type="text"
                  value={header.customerName}
                  onChange={(e) => setHeader({ ...header, customerName: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
                <input
                  type="text"
                  value={header.customerPhone}
                  onChange={(e) => setHeader({ ...header, customerPhone: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Sold By</label>
                <ComboInput
                  value={header.soldBy}
                  onChange={(v) => setHeader({ ...header, soldBy: v })}
                  options={soldByOptions}
                  listId="soldby-list"
                />
              </div>
            </div>

            {/* Lines */}
            <div className="space-y-3">
              {lines.map((l, idx) => {
                const f = lineFigures(l)
                const cat = header.category
                return (
                  <div key={l.key} className="rounded-lg border border-slate-200 p-3 space-y-3">
                    <div className="flex justify-between items-center">
                      <div className="text-xs font-semibold text-slate-600">
                        {lines.length > 1 ? 'Line ' + (idx + 1) : cat === 'gutter' ? 'Item details' : 'Product details'}
                      </div>
                      {lines.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
                          className="text-xs text-red-600 underline"
                        >
                          Remove line
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                      {cat === 'aluminium' && (
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">Supplier</label>
                          <ComboInput
                            value={l.supplier}
                            onChange={(v) => updateLine(l.key, { supplier: v })}
                            options={SALES_LISTS.AluSuppliers}
                            listId={'sup-' + l.key}
                          />
                        </div>
                      )}
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          {cat === 'gutter' ? 'Item *' : 'Product *'}
                        </label>
                        <ComboInput
                          value={l.product}
                          required
                          onChange={(v) => updateLine(l.key, { product: v }, true)}
                          options={productList(cat)}
                          listId={'prod-' + l.key}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Colour</label>
                        <ComboInput
                          value={l.colour}
                          onChange={(v) => updateLine(l.key, { colour: v }, cat === 'stone' || cat === 'aluzinc')}
                          options={colourList(cat)}
                          listId={'col-' + l.key}
                        />
                      </div>
                      {cat !== 'gutter' && (
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">{cat === 'aluzinc' ? 'Gauge' : 'Grade'}</label>
                          <ComboInput
                            value={l.grade}
                            onChange={(v) => updateLine(l.key, { grade: v }, true)}
                            options={gradeList(cat)}
                            listId={'grd-' + l.key}
                          />
                        </div>
                      )}
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Supplied? *</label>
                        <select
                          value={l.supplied}
                          disabled={Boolean(editing)}
                          onChange={(e) => {
                            const val = e.target.value as '' | 'Yes' | 'No'
                            updateLine(l.key, { supplied: val, ...(val === 'No' ? { source: '' } : {}) })
                          }}
                          className={
                            'w-full rounded-lg border px-3 py-2 text-sm bg-white ' +
                            (!l.supplied ? 'border-amber-400' : 'border-slate-300')
                          }
                        >
                          <option value="">— Select —</option>
                          <option value="Yes">Yes — Supplied</option>
                          {!editing && <option value="No">No — Not yet supplied (Deposit only)</option>}
                        </select>
                        {l.supplied === 'No' && (
                          <div className="text-[11px] text-amber-700 mt-0.5">
                            Logs to Deposits only (no stock deducted).
                          </div>
                        )}
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Source {l.supplied === 'Yes' ? '*' : ''}
                        </label>
                        <select
                          value={l.supplied === 'No' ? '' : l.source}
                          disabled={l.supplied === 'No'}
                          onChange={(e) => updateLine(l.key, { source: e.target.value })}
                          className={
                            'w-full rounded-lg border px-3 py-2 text-sm ' +
                            (l.supplied === 'No'
                              ? 'border-slate-200 bg-slate-100 text-slate-400'
                              : l.supplied === 'Yes' && !l.source
                                ? 'border-amber-400 bg-white'
                                : 'border-slate-300 bg-white')
                          }
                        >
                          <option value="">
                            {l.supplied === 'No' ? 'Deposit only (not supplied)' : '— Select source —'}
                          </option>
                          {SALES_LISTS.SourceList.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                          {l.source && !(SALES_LISTS.SourceList as readonly string[]).includes(l.source) && (
                            <option value={l.source}>{l.source}</option>
                          )}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Qty</label>
                        <input
                          type="number"
                          step="any"
                          min="0"
                          value={l.qty}
                          onChange={(e) => updateLine(l.key, { qty: e.target.value })}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">List Price</label>
                        <input
                          type="number"
                          step="any"
                          value={l.listPrice}
                          onChange={(e) => updateLine(l.key, { listPrice: e.target.value, listPriceTouched: true })}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Discount (per unit)</label>
                        <input
                          type="number"
                          step="any"
                          value={l.discount}
                          onChange={(e) => updateLine(l.key, { discount: e.target.value })}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Unit Price {l.unitManual ? '(typed)' : '(auto)'}
                        </label>
                        <input
                          type="number"
                          step="any"
                          value={l.unitManual ? l.unitPrice : numText(f.unitPrice)}
                          onChange={(e) => updateLine(l.key, { unitPrice: e.target.value, unitManual: true })}
                          className={
                            'w-full rounded-lg border px-3 py-2 text-sm ' +
                            (l.unitManual ? 'border-amber-400 bg-amber-50' : 'border-slate-200 bg-slate-100')
                          }
                        />
                        {l.unitManual && (
                          <button
                            type="button"
                            onClick={() => updateLine(l.key, { unitManual: false, unitPrice: '' })}
                            className="text-[11px] text-[#004aad] underline mt-0.5"
                          >
                            Use auto (List − Discount)
                          </button>
                        )}
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Amount {l.amountManual ? '(typed)' : '(auto)'}
                        </label>
                        <input
                          type="number"
                          step="any"
                          value={l.amountManual ? l.amount : numText(f.amount)}
                          onChange={(e) => updateLine(l.key, { amount: e.target.value, amountManual: true })}
                          className={
                            'w-full rounded-lg border px-3 py-2 text-sm font-semibold ' +
                            (l.amountManual ? 'border-amber-400 bg-amber-50' : 'border-slate-200 bg-slate-100')
                          }
                        />
                        {l.amountManual && (
                          <button
                            type="button"
                            onClick={() => updateLine(l.key, { amountManual: false, amount: '' })}
                            className="text-[11px] text-[#004aad] underline mt-0.5"
                          >
                            Use auto (Qty × Unit Price)
                          </button>
                        )}
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Amount Paid</label>
                        <div className="flex gap-1">
                          <input
                            type="number"
                            step="any"
                            value={l.amountPaid}
                            onChange={(e) => updateLine(l.key, { amountPaid: e.target.value })}
                            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                          />
                          <button
                            type="button"
                            title="Mark fully paid"
                            onClick={() => updateLine(l.key, { amountPaid: f.amount !== null ? String(f.amount) : '' })}
                            className="rounded-lg border border-emerald-300 text-emerald-700 px-2 text-[11px] font-semibold whitespace-nowrap"
                          >
                            Full
                          </button>
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Balance (Paid − Amount)</label>
                        <div
                          className={
                            'rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-sm font-semibold tabular-nums ' +
                            ((f.balance ?? 0) < 0 ? 'text-red-700' : 'text-slate-800')
                          }
                        >
                          {naira(f.balance)}
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Paid By</label>
                        <ComboInput
                          value={l.paidBy}
                          onChange={(v) => updateLine(l.key, { paidBy: v })}
                          options={SALES_LISTS.PaidByList}
                          listId={'pb-' + l.key}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
                        <ComboInput
                          value={l.statusTouched ? l.status : f.paymentState}
                          onChange={(v) => updateLine(l.key, { status: v, statusTouched: true })}
                          options={statusOptions}
                          listId={'st-' + l.key}
                        />
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          Payment:{' '}
                          <span className={'rounded-full border px-1.5 ' + paymentBadgeClass(derivePaymentState(f.amount, f.amountPaid))}>
                            {f.paymentState}
                          </span>
                        </div>
                      </div>
                      <div className="col-span-2 md:col-span-4">
                        <label className="block text-xs font-medium text-slate-700 mb-1">Note</label>
                        <input
                          type="text"
                          value={l.note}
                          onChange={(e) => updateLine(l.key, { note: e.target.value })}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        />
                      </div>
                    </div>
                  </div>
                )
              })}
              {!editing && (
                <button
                  type="button"
                  onClick={() => setLines((ls) => [...ls, { ...blankLine(header.category), colour: ls[ls.length - 1]?.colour || '' }])}
                  className="rounded-lg border border-dashed border-slate-400 text-slate-700 hover:bg-slate-50 px-3 py-2 text-sm"
                >
                  + Add another line
                </button>
              )}
            </div>
            </div>

            {/* Pinned footer */}
            <div className="shrink-0 border-t border-slate-200 bg-white px-4 py-3 sm:px-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-[#004aad] hover:bg-[#003b8a] text-white font-semibold px-4 py-2 text-sm disabled:opacity-50"
              >
                {saving ? 'Saving…' : editing ? 'Save Changes' : 'Record Sale'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* History drawer */}
      {historyFor && (
        <div className="fixed inset-0 z-50 bg-black/40 flex justify-end" onClick={() => setHistoryFor(null)}>
          <div
            className="bg-white w-full max-w-md h-full overflow-y-auto p-5 shadow-xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-start">
              <div>
                <h3 className="text-base font-bold text-slate-900">Record History</h3>
                <div className="text-xs text-slate-600">
                  {historyFor.customer_name || '—'} · {historyFor.product_or_item} ·{' '}
                  {formatDisplayDate(historyFor.sale_date || '')}
                </div>
              </div>
              <button type="button" onClick={() => setHistoryFor(null)} className="text-slate-500 text-sm">
                ✕
              </button>
            </div>
            <div className="text-xs text-slate-600 space-y-0.5">
              <div>
                Created by <span className="font-semibold">{historyFor.created_by_username || '—'}</span> ·{' '}
                {lagosStamp(historyFor.created_at)}
              </div>
              <div>
                Last updated by <span className="font-semibold">{historyFor.updated_by_username || '—'}</span> ·{' '}
                {lagosStamp(historyFor.updated_at)}
              </div>
              {historyFor.import_source && <div>Imported from sales book: {historyFor.import_source}</div>}
              {historyFor.import_notes && (
                <div className="rounded-md bg-amber-50 border border-amber-200 p-2 text-amber-900">
                  Import notes: {historyFor.import_notes}
                </div>
              )}
              {historyFor.is_voided ? <div className="text-red-700">Voided: {historyFor.void_reason}</div> : null}
            </div>
            {historyLoading ? (
              <div className="text-sm text-slate-500">Loading history…</div>
            ) : history.length === 0 ? (
              <div className="text-sm text-slate-500">No history entries.</div>
            ) : (
              <ul className="space-y-2">
                {history.map((h) => {
                  let changes: Record<string, unknown> = {}
                  try {
                    changes = h.changes_json ? JSON.parse(h.changes_json) : {}
                  } catch {
                    changes = {}
                  }
                  return (
                    <li key={h.id} className="rounded-lg border border-slate-200 p-2 text-xs">
                      <div className="font-semibold text-slate-800">
                        {h.action.toUpperCase()} by {h.actor_username}
                        <span className="font-normal text-slate-500"> · {lagosStamp(h.created_at)} WAT</span>
                      </div>
                      {h.action === 'updated' ? (
                        <ul className="mt-1 space-y-0.5 text-slate-700">
                          {Object.entries(changes).map(([k, v]) => {
                            const c = v as { from: unknown; to: unknown }
                            return (
                              <li key={k}>
                                <span className="font-medium">{k.replace(/_/g, ' ')}</span>: {String(c.from ?? '—')} →{' '}
                                {String(c.to ?? '—')}
                              </li>
                            )
                          })}
                        </ul>
                      ) : (
                        Object.keys(changes).length > 0 && (
                          <div className="mt-1 text-slate-600 break-words">
                            {Object.entries(changes)
                              .filter(([, v]) => v !== null && v !== '' && typeof v !== 'object')
                              .slice(0, 8)
                              .map(([k, v]) => k.replace(/_/g, ' ') + ': ' + String(v))
                              .join(' · ')}
                          </div>
                        )
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* Void modal */}
      {voiding && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-5 shadow-xl max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain space-y-4">
            <h3 className="text-base font-bold text-slate-900">Void Sale Record</h3>
            <p className="text-xs text-slate-600">
              Voiding hides the line from totals but keeps it, with your reason, in the history. Admin can restore it.
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Reason for voiding *</label>
              <input
                type="text"
                value={voidReason}
                onChange={(e) => setVoidReason(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setVoiding(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!voidReason.trim()}
                onClick={handleVoid}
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

function ComboInput({
  value,
  onChange,
  options,
  listId,
  required,
}: {
  value: string
  onChange: (v: string) => void
  options: readonly string[]
  listId: string
  required?: boolean
}) {
  return (
    <>
      <input
        type="text"
        list={listId}
        required={required}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Choose or type"
        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
      />
      <datalist id={listId}>
        {options.map((o) => (
          <option key={o} value={o} />
        ))}
      </datalist>
    </>
  )
}