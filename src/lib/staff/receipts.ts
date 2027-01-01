// E-Receipts helpers for the staff portal (Ideal Roofing System).
// Pure functions with ZERO imports so unit tests can load this file directly (like ./sales.ts and ./stock.ts).
// Receipts only ever carry selling / payment amounts — never cost prices or warehouse stock.

/**
 * Legacy short staff names -> full names printed on E-Receipts ("Issued By").
 * Kept inline so this module stays import-free for the unit tests.
 */
const RECEIPT_LEGACY_STAFF_NAMES: Record<string, string> = {
  folake: 'Folake Shotayo',
  'ms folake': 'Folake Shotayo',
  jennifer: 'Jennifer Ogbodo',
  'ms jennifer': 'Jennifer Ogbodo',
  admin: 'Michael Chibuzo',
  chibuzo: 'Michael Chibuzo',
  'chibuzo (admin)': 'Michael Chibuzo',
  'admin (chibuzo)': 'Michael Chibuzo',
}

export function fullStaffNameForReceipt(name: string | null | undefined): string {
  const trimmed = String(name ?? '').trim().replace(/\s+/g, ' ')
  return RECEIPT_LEGACY_STAFF_NAMES[trimmed.toLowerCase()] ?? trimmed
}

export const RECEIPT_START_NUMBER = 10001

export const RECEIPT_PAYMENT_METHODS = [
  'Bank Transfer (Zenith)',
  'Bank Transfer (Opay)',
  'Bank Transfer (UBA)',
  'Bank Transfer (Moniepoint)',
  'Cash',
  'POS',
  'Cheque',
  'Transfer',
] as const

export type ReceiptPaymentMethod = (typeof RECEIPT_PAYMENT_METHODS)[number]
export type ReceiptPaymentStatus = 'PAID' | 'PART PAID'

export const RECEIPT_NOTE_TEXT =
  'This is an official electronic receipt issued by Ideal Roofing System. Scan the QR code to verify authenticity.'

const ONES = [
  '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
  'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen',
]
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety']
const SCALES = ['', ' Thousand', ' Million', ' Billion', ' Trillion', ' Quadrillion']

function twoDigitsToWords(n: number): string {
  if (n < 20) return ONES[n]
  const t = Math.floor(n / 10)
  const o = n % 10
  return TENS[t] + (o ? '-' + ONES[o] : '')
}

function threeDigitsToWords(n: number): string {
  const h = Math.floor(n / 100)
  const r = n % 100
  if (h && r) return ONES[h] + ' Hundred and ' + twoDigitsToWords(r)
  if (h) return ONES[h] + ' Hundred'
  return twoDigitsToWords(r)
}

/** Whole number (0 .. 999 quadrillion) to English words, Nigerian style with commas between groups. */
export function integerToWords(value: number): string {
  let n = Math.floor(Math.abs(value))
  if (!Number.isFinite(n)) return ''
  if (n === 0) return 'Zero'
  const groups: number[] = []
  while (n > 0) {
    groups.push(n % 1000)
    n = Math.floor(n / 1000)
  }
  const parts: string[] = []
  for (let i = groups.length - 1; i >= 0; i--) {
    if (groups[i] === 0) continue
    parts.push(threeDigitsToWords(groups[i]) + (SCALES[i] ?? ''))
  }
  return parts.join(', ')
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100
}

/**
 * Converts a Naira amount to words.
 *   1500000  -> "One Million, Five Hundred Thousand Naira Only"
 *   42500.5  -> "Forty-Two Thousand, Five Hundred Naira and Fifty Kobo Only"
 */
export function nairaToWords(amount: number): string {
  const amt = Number(amount)
  if (!Number.isFinite(amt) || amt < 0) return ''
  const totalKobo = Math.round(amt * 100)
  const naira = Math.floor(totalKobo / 100)
  const kobo = totalKobo % 100

  const nairaUnit = naira === 1 ? 'Naira' : 'Naira'
  const koboUnit = kobo === 1 ? 'Kobo' : 'Kobo'

  if (naira === 0 && kobo > 0) {
    return integerToWords(kobo) + ' ' + koboUnit + ' Only'
  }
  let out = integerToWords(naira) + ' ' + nairaUnit
  if (kobo > 0) out += ' and ' + integerToWords(kobo) + ' ' + koboUnit
  return out + ' Only'
}

/** Maps a sales-book "Paid By" value (Zenith, Cash, POS, ...) to a receipt payment method. */
export function mapPaidByToPaymentMethod(paidBy: string | null | undefined): string {
  const v = String(paidBy ?? '').trim()
  if (!v) return ''
  const lower = v.toLowerCase()
  if (lower === 'zenith') return 'Bank Transfer (Zenith)'
  if (lower === 'opay') return 'Bank Transfer (Opay)'
  if (lower === 'uba') return 'Bank Transfer (UBA)'
  if (lower === 'moniepoint') return 'Bank Transfer (Moniepoint)'
  if (lower === 'cash') return 'Cash'
  if (lower === 'pos') return 'POS'
  if (lower === 'cheque' || lower === 'check') return 'Cheque'
  if (lower === 'transfer' || lower === 'bank transfer') return 'Transfer'
  const exact = RECEIPT_PAYMENT_METHODS.find((m) => m.toLowerCase() === lower)
  return exact ?? v
}

export function computeReceiptBalance(totalOrderAmount: number, totalPaidToDate: number): number {
  return Math.max(0, round2(totalOrderAmount - totalPaidToDate))
}

export function deriveReceiptStatus(balanceRemaining: number): ReceiptPaymentStatus {
  return balanceRemaining <= 0.004 ? 'PAID' : 'PART PAID'
}

/** Only Admin may void or restore receipts. */
export function canVoidReceipts(role: string | null | undefined): boolean {
  return role === 'admin'
}

/** Admin and staff (Folake, Jennifer) may list, view, create and print receipts. */
export function canUseReceipts(role: string | null | undefined): boolean {
  return role === 'admin' || role === 'staff'
}

export function formatReceiptNumber(n: number): string {
  return String(n).padStart(5, '0')
}

export interface ReceiptItem {
  name: string
  qty: number | null
  unit: string | null
  unitPrice: number | null
  amount: number | null
}

export class ReceiptInputError extends Error {}

export interface NormalizedReceipt {
  receipt_date: string
  pi_number: string | null
  invoice_id: string | null
  sale_id: string | null
  deposit_id: string | null
  customer_name: string
  customer_phone: string | null
  customer_address: string | null
  description: string
  items: ReceiptItem[]
  total_order_amount: number
  amount_paid_now: number
  total_paid_to_date: number
  balance_remaining: number
  amount_in_words: string
  payment_method: string
  payment_reference: string | null
  payment_status: ReceiptPaymentStatus
  received_by: string
  notes: string | null
}

function str(v: unknown, max = 500): string {
  if (v === null || v === undefined) return ''
  return String(v).trim().slice(0, max)
}

function optStr(v: unknown, max = 500): string | null {
  const s = str(v, max)
  return s ? s : null
}

function money(v: unknown, label: string, required: boolean): number | null {
  if (v === null || v === undefined || v === '') {
    if (required) throw new ReceiptInputError(label + ' is required')
    return null
  }
  const cleaned = typeof v === 'string' ? v.replace(/[₦,\s]/g, '') : v
  const n = Number(cleaned)
  if (!Number.isFinite(n)) throw new ReceiptInputError(label + ' must be a number')
  if (n < 0) throw new ReceiptInputError(label + ' cannot be negative')
  if (n > 1e15) throw new ReceiptInputError(label + ' is too large')
  return round2(n)
}

function numOrNull(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = Number(typeof v === 'string' ? v.replace(/,/g, '') : v)
  return Number.isFinite(n) ? n : null
}

export function normalizeReceiptItems(raw: unknown): ReceiptItem[] {
  if (raw === null || raw === undefined || raw === '') return []
  let arr: unknown = raw
  if (typeof raw === 'string') {
    try {
      arr = JSON.parse(raw)
    } catch {
      return []
    }
  }
  if (!Array.isArray(arr)) return []
  const out: ReceiptItem[] = []
  for (const it of arr.slice(0, 60)) {
    if (!it || typeof it !== 'object') continue
    const o = it as Record<string, unknown>
    const name = str(o.name ?? o.item_name, 300)
    if (!name) continue
    out.push({
      name,
      qty: numOrNull(o.qty ?? o.quantity),
      unit: optStr(o.unit, 40),
      unitPrice: numOrNull(o.unitPrice ?? o.unit_price),
      amount: numOrNull(o.amount),
    })
  }
  return out
}

export function isIsoDate(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false
  const d = new Date(v + 'T00:00:00Z')
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v
}

/**
 * Validates and normalizes a receipt payload from the portal.
 * Accepts camelCase (portal form) or snake_case field names.
 * balance_remaining and payment_status are always computed on the server.
 */
export function normalizeReceiptInput(
  raw: Record<string, unknown>,
  opts: { today: string; receivedBy: string }
): NormalizedReceipt {
  const g = (camel: string, snake: string) => (raw[camel] !== undefined ? raw[camel] : raw[snake])

  const receiptDate = str(g('receiptDate', 'receipt_date'), 10) || opts.today
  if (!isIsoDate(receiptDate)) throw new ReceiptInputError('Receipt date must be a valid date (YYYY-MM-DD)')

  const customerName = str(g('customerName', 'customer_name'), 200)
  if (!customerName) throw new ReceiptInputError('Customer name is required')

  const description = str(raw.description, 1000)
  if (!description) throw new ReceiptInputError('Description of what the payment covers is required')

  const totalOrder = money(g('totalOrderAmount', 'total_order_amount'), 'Total order amount', true) as number
  const paidNow = money(g('amountPaidNow', 'amount_paid_now'), 'Amount paid (this receipt)', true) as number
  if (paidNow <= 0) throw new ReceiptInputError('Amount paid (this receipt) must be greater than zero')

  let paidToDate = money(g('totalPaidToDate', 'total_paid_to_date'), 'Total paid to date', false)
  if (paidToDate === null) paidToDate = paidNow
  if (paidToDate + 0.004 < paidNow) {
    throw new ReceiptInputError('Total paid to date cannot be less than the amount paid on this receipt')
  }

  const paymentMethod = str(g('paymentMethod', 'payment_method'), 100)
  if (!paymentMethod) throw new ReceiptInputError('Payment method is required')

  const issuedRaw = ['receivedBy', 'received_by', 'issuedBy', 'issued_by']
    .map((k) => raw[k])
    .find((v) => v !== undefined)
  const receivedBy = fullStaffNameForReceipt(str(issuedRaw, 100) || opts.receivedBy)
  if (!receivedBy) throw new ReceiptInputError('Issued by is required')

  const balance = computeReceiptBalance(totalOrder, paidToDate)

  return {
    receipt_date: receiptDate,
    pi_number: optStr(g('piNumber', 'pi_number'), 40),
    invoice_id: optStr(g('invoiceId', 'invoice_id'), 64),
    sale_id: optStr(g('saleId', 'sale_id'), 64),
    deposit_id: optStr(g('depositId', 'deposit_id'), 64),
    customer_name: customerName,
    customer_phone: optStr(g('customerPhone', 'customer_phone'), 60),
    customer_address: optStr(g('customerAddress', 'customer_address'), 300),
    description,
    items: normalizeReceiptItems(raw.items ?? raw.items_json),
    total_order_amount: totalOrder,
    amount_paid_now: paidNow,
    total_paid_to_date: paidToDate,
    balance_remaining: balance,
    amount_in_words: nairaToWords(paidNow),
    payment_method: paymentMethod,
    payment_reference: optStr(g('paymentReference', 'payment_reference'), 120),
    payment_status: deriveReceiptStatus(balance),
    received_by: receivedBy,
    notes: optStr(raw.notes, 1000),
  }
}

export interface ReceiptRow {
  id: string
  receipt_number: string
  receipt_date: string
  pi_number: string | null
  invoice_id: string | null
  sale_id: string | null
  deposit_id: string | null
  customer_name: string
  customer_phone: string | null
  customer_address: string | null
  description: string
  items_json: string | null
  total_order_amount: number
  amount_paid_now: number
  total_paid_to_date: number
  balance_remaining: number
  amount_in_words: string
  payment_method: string
  payment_reference: string | null
  payment_status: ReceiptPaymentStatus
  received_by: string
  notes: string | null
  verify_token: string
  is_voided: number
  void_reason: string | null
  voided_by_username: string | null
  voided_at: string | null
  created_by_user_id: string | null
  created_by_username: string
  created_at: string
  updated_at: string
}

/** Multi-PI receipts carry their allocation breakdown (see receipt-allocations.ts). */
export type ReceiptOut = ReceiptRow & {
  items: ReceiptItem[]
  allocations?: Array<{
    id: string
    receipt_id: string
    invoice_id: string
    pi_number: string
    category_name: string
    pi_total: number
    previously_paid: number
    amount_applied: number
    balance_after: number
    sort_order: number
    created_at: string
  }>
}

export function receiptOut(row: ReceiptRow): ReceiptOut {
  return { ...row, items: normalizeReceiptItems(row.items_json) }
}

export function summarizeReceipts(rows: Array<Pick<ReceiptRow, 'is_voided' | 'payment_status' | 'amount_paid_now'>>) {
  const s = { count: 0, totalCollected: 0, paidCount: 0, partPaidCount: 0, voidedCount: 0 }
  for (const r of rows) {
    if (r.is_voided) {
      s.voidedCount++
      continue
    }
    s.count++
    s.totalCollected += Number(r.amount_paid_now) || 0
    if (r.payment_status === 'PAID') s.paidCount++
    else s.partPaidCount++
  }
  s.totalCollected = round2(s.totalCollected)
  return s
}
