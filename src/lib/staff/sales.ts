// Sales book configuration: dropdown lists (Lists tab) and SELLING list prices
// (Prices tab) copied from the staff sales book sales_book.xlsx.
// Selling prices only — no cost prices, margins or warehouse stock counts.

export type SalesCategory = 'stone' | 'aluminium' | 'gutter' | 'aluzinc'
export const SALES_CATEGORIES: SalesCategory[] = ['stone', 'aluminium', 'gutter', 'aluzinc']

export const SALES_CATEGORY_LABELS: Record<SalesCategory, string> = {
  stone: 'Stone Sales',
  aluminium: 'Aluminium Sales',
  gutter: 'Gutter Sales',
  aluzinc: 'Alu Zinc Sales',
}

export const SALES_LISTS = {
  "AluProducts": [
    "Longspan",
    "Steptiles",
    "Metrocopo"
  ],
  "AluColours": [
    "Beige",
    "Ivory Beige",
    "Grey",
    "Stucco",
    "Light Blue",
    "T/Black",
    "Nut Brown",
    "Chocolate",
    "Post Office Red",
    "Bush Green",
    "TC Red",
    "Deep Blue",
    "Copper Blue",
    "Pale Green",
    "White"
  ],
  "AluGrades": [
    "0.45 Caliper",
    "0.45mm",
    "0.45mm Market",
    "0.45mm market grade",
    "0.55mm Caliper",
    "0.55mm Cliper",
    "0.55mm"
  ],
  "AluSuppliers": [
    "Ezeugo",
    "Ide Global"
  ],
  "StoneProducts": [
    "Bond",
    "Classic",
    "Milano",
    "Shingle",
    "Roman",
    "Romania",
    "Wood Shake",
    "Flatsheet",
    "Gerard Ridges",
    "Bargeboard"
  ],
  "StoneColours": [
    "Black",
    "Wine",
    "Wine with Black Patch",
    "Wine with Black Dot",
    "White and Black",
    "Coffee Black",
    "Charcoal",
    "Grey",
    "Green",
    "Nut Brown",
    "Spanish Red"
  ],
  "StoneGrades": [
    "0.50mm",
    "0.55mm",
    "0.65mm"
  ],
  "GutterItems": [
    "Gutter",
    "Pipe",
    "Hanger",
    "Clip",
    "Elbow",
    "Diverter",
    "Outside",
    "Inside",
    "Outlet",
    "Gutter Joint",
    "Pipe Joint",
    "End Cap",
    "Wire",
    "Big Gum",
    "Abro Roof Cement",
    "Sunbreaker",
    "Big Sealant and Sand",
    "Small Sealant and Sand",
    "1 inch nail",
    "2 inch nail",
    "Gerard Nail",
    "Screw",
    "Tornado Nail"
  ],
  "GutterColour": [
    "Black",
    "White",
    "N/A"
  ],
  "SourceList": [
    "From store",
    "Bought in"
  ],
  "StatusList": [
    "Unpaid",
    "Part Paid",
    "Paid",
    "Delivered",
    "Installed",
    "Cancelled"
  ],
  "PaidByList": [
    "Zenith",
    "Cash",
    "POS",
    "Cheque",
    "Moniepoint",
    "UBA",
    "Opay",
    "Transfer"
  ],
  "SoldByList": [
    "Chinaza",
    "Jennifer",
    "Folake",
    "Michael",
    "Other"
  ]
} as const

export const SALES_PRICES: {
  gutter: Record<string, number>
  stone: Record<string, number>
  aluminium: Record<string, number>
  aluzinc: Record<string, number>
} = {
  "gutter": {
    "Gutter": 4750,
    "Pipe": 4400,
    "Hanger": 350,
    "Clip": 350,
    "Elbow": 750,
    "Diverter": 750,
    "Outside": 1250,
    "Inside": 1250,
    "Outlet": 1250,
    "Gutter Joint": 750,
    "Pipe Joint": 750,
    "End Cap": 1200,
    "Wire": 1500,
    "Big Gum": 9500,
    "Abro Roof Cement": 25000,
    "Sunbreaker": 9000,
    "Big Sealant and Sand": 9000,
    "Small Sealant and Sand": 6000,
    "1 inch nail": 2000,
    "2 inch nail": 2000,
    "Gerard Nail": 9000,
    "Screw": 6000,
    "Tornado Nail": 1600
  },
  "stone": {
    "Bond|0.50mm|ANY": 4600,
    "Bond|0.55mm|ANY": 5200,
    "Bond|0.55mm|Coffee Black": 5300,
    "Bond|0.70mm|ANY": 9000,
    "Classic|0.50mm|ANY": 4600,
    "Classic|0.55mm|ANY": 5200,
    "Classic|0.65mm|ANY": 6500,
    "Milano|0.50mm|ANY": 4800,
    "Milano|0.55mm|ANY": 5200,
    "Shingle|0.50mm|ANY": 4800,
    "Shingle|0.55mm|ANY": 5200,
    "Roman|0.50mm|ANY": 5000,
    "Roman|0.55mm|ANY": 5400,
    "Romania|0.55mm|ANY": 5800,
    "Wood Shake|0.55mm|ANY": 5400,
    "Flatsheet|0.50mm|ANY": 4700,
    "Flatsheet|0.55mm|ANY": 4600,
    "Gerard Ridges|0.55mm|ANY": 2800,
    "Bargeboard|0.55mm|ANY": 3500
  },
  "aluminium": {
    "Longspan|Market 0.50mm|ANY": 6800,
    "Longspan|0.50mm|ANY": 6800,
    "Longspan|0.50mm Market|ANY": 6800,
    "Longspan|0.50mm market grade|ANY": 6800,
    "Longspan|Market 0.40mm|ANY": 5600,
    "Longspan|0.40mm|ANY": 5600,
    "Longspan|0.40mm Market|ANY": 5600,
    "Longspan|0.40mm market grade|ANY": 5600,
    "Longspan|Caliper 0.70mm|ANY": 15800,
    "Longspan|0.70 Caliper|ANY": 15800,
    "Longspan|0.70mm Caliper|ANY": 15800,
    "Longspan|Market 0.55mm|ANY": 7900,
    "Longspan|0.55mm|ANY": 7900,
    "Longspan|0.55mm Market|ANY": 7900,
    "Longspan|0.55mm market grade|ANY": 7900,
    "Longspan|Market 0.45mm|ANY": 6000,
    "Longspan|0.45mm|ANY": 6000,
    "Longspan|0.45mm Market|ANY": 6000,
    "Longspan|0.45mm market|ANY": 6000,
    "Longspan|0.45 Market|ANY": 6000,
    "Longspan|0.45mm market grade|ANY": 6000,
    "Longspan|Caliper 0.55mm|ANY": 13000,
    "Longspan|0.55 Caliper|ANY": 13000,
    "Longspan|0.55mm Caliper|ANY": 13000,
    "Longspan|0.55mm Cliper|ANY": 13000,
    "Longspan|Caliper 0.45mm|ANY": 9700,
    "Longspan|0.45 Caliper|ANY": 9700,
    "Longspan|0.45mm Caliper|ANY": 9700,
    "Steptiles|Market 0.55mm|ANY": 8200,
    "Steptiles|0.55mm|ANY": 8200,
    "Steptiles|0.55mm Market|ANY": 8200,
    "Steptiles|0.55mm market grade|ANY": 8200,
    "Steptiles|Market 0.45mm|ANY": 6300,
    "Steptiles|0.45mm|ANY": 6300,
    "Steptiles|0.45mm Market|ANY": 6300,
    "Steptiles|0.45mm market|ANY": 6300,
    "Steptiles|0.45 Market|ANY": 6300,
    "Steptiles|0.45mm market grade|ANY": 6300,
    "Steptiles|Market 0.50mm|ANY": 7100,
    "Steptiles|0.50mm|ANY": 7100,
    "Steptiles|0.50mm Market|ANY": 7100,
    "Steptiles|0.50mm market grade|ANY": 7100,
    "Steptiles|Caliper 0.45mm|ANY": 10000,
    "Steptiles|0.45 Caliper|ANY": 10000,
    "Steptiles|0.45mm Caliper|ANY": 10000,
    "Steptiles|Caliper 0.55mm|ANY": 13300,
    "Steptiles|0.55 Caliper|ANY": 13300,
    "Steptiles|0.55mm Caliper|ANY": 13300,
    "Steptiles|0.55mm Cliper|ANY": 13300,
    "Metrocopo|Market 0.55mm|ANY": 8300,
    "Metrocopo|0.55mm|ANY": 8300,
    "Metrocopo|0.55mm Market|ANY": 8300,
    "Metrocopo|0.55mm market grade|ANY": 8300,
    "Metrocopo|Market 0.45mm|ANY": 6400,
    "Metrocopo|0.45mm|ANY": 6400,
    "Metrocopo|0.45mm Market|ANY": 6400,
    "Metrocopo|0.45mm market|ANY": 6400,
    "Metrocopo|0.45 Market|ANY": 6400,
    "Metrocopo|0.45mm market grade|ANY": 6400,
    "Metrocopo|Market 0.50mm|ANY": 7200,
    "Metrocopo|0.50mm|ANY": 7200,
    "Metrocopo|0.50mm Market|ANY": 7200,
    "Metrocopo|0.50mm market grade|ANY": 7200,
    "Metrocopo|Caliper 0.45mm|ANY": 10100,
    "Metrocopo|0.45 Caliper|ANY": 10100,
    "Metrocopo|0.45mm Caliper|ANY": 10100,
    "Metrocopo|Caliper 0.55mm|ANY": 13400,
    "Metrocopo|0.55 Caliper|ANY": 13400,
    "Metrocopo|0.55mm Caliper|ANY": 13400,
    "Metrocopo|0.55mm Cliper|ANY": 13400
  },
  "aluzinc": {
    "Alu Zinc|0.20mm|ANY": 53000
  }
}

/** Payment state derived from money, independent of the Status text (which may say Delivered etc.). */
export type PaymentState = 'Paid' | 'Part Paid' | 'Unpaid'

export function isSalesCategory(v: unknown): v is SalesCategory {
  return v === 'stone' || v === 'aluminium' || v === 'gutter' || v === 'aluzinc'
}

function norm(v: string | null | undefined): string {
  return (v ?? '').trim()
}

function findKey(map: Record<string, number>, key: string): number | null {
  if (key in map) return map[key]
  const lower = key.toLowerCase()
  for (const k of Object.keys(map)) {
    if (k.toLowerCase() === lower) return map[k]
  }
  return null
}

/**
 * Selling list price lookup, matching the sales book formulas:
 * - Gutter: VLOOKUP(Item, Prices gutter list)
 * - Stone: Product|Grade|Colour, falling back to Product|Grade|ANY
 * - Aluminium: Product|Grade|ANY
 * - Alu Zinc: Product|Gauge|ANY (₦53,000 / bundle)
 */
export function lookupSalesListPrice(
  category: SalesCategory,
  product: string | null | undefined,
  grade?: string | null,
  colour?: string | null
): number | null {
  const p = norm(product)
  if (!p) return null
  if (category === 'gutter') return findKey(SALES_PRICES.gutter, p)
  if (category === 'aluzinc') {
    // Alu Zinc is sold per bundle; the gauge defaults to 0.20mm and every colour has the same price.
    const ag = norm(grade) || '0.20mm'
    return findKey(SALES_PRICES.aluzinc, `${p}|${ag}|ANY`)
  }
  const g = norm(grade)
  if (!g) return null
  if (category === 'stone') {
    const c = norm(colour) || 'ANY'
    const exact = findKey(SALES_PRICES.stone, `${p}|${g}|${c}`)
    if (exact !== null) return exact
    return findKey(SALES_PRICES.stone, `${p}|${g}|ANY`)
  }
  return findKey(SALES_PRICES.aluminium, `${p}|${g}|ANY`)
}

export interface SaleFiguresInput {
  listPrice: number | null
  discount: number | null
  qty: number | null
  amountPaid: number | null
  /** Manual unit price typed over the formula (optional). */
  unitPriceOverride?: number | null
  /** Manual amount typed over the formula (optional). */
  amountOverride?: number | null
}

export interface SaleFigures {
  unitPrice: number | null
  amount: number | null
  amountPaid: number
  balance: number | null
  paymentState: PaymentState
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100
}

/**
 * Sales book formulas:
 *   Unit Price = List Price - Discount (blank discount = 0)
 *   Amount     = Qty x Unit Price
 *   Balance    = Amount Paid - Amount   (negative = client still owes)
 */
export function computeSaleFigures(input: SaleFiguresInput): SaleFigures {
  const discount = input.discount ?? 0
  let unitPrice: number | null
  if (input.unitPriceOverride !== undefined && input.unitPriceOverride !== null) {
    unitPrice = input.unitPriceOverride
  } else {
    unitPrice = input.listPrice === null ? null : input.listPrice - discount
  }
  let amount: number | null
  if (input.amountOverride !== undefined && input.amountOverride !== null) {
    amount = input.amountOverride
  } else {
    amount = input.qty === null || unitPrice === null ? null : input.qty * unitPrice
  }
  const amountPaid = input.amountPaid ?? 0
  const balance = amount === null ? null : amountPaid - amount
  if (unitPrice !== null) unitPrice = round2(unitPrice)
  if (amount !== null) amount = round2(amount)
  return {
    unitPrice,
    amount,
    amountPaid: round2(amountPaid),
    balance: balance === null ? null : round2(balance),
    paymentState: derivePaymentState(amount, amountPaid),
  }
}

/** Unpaid when nothing is paid; Paid when paid covers the amount; otherwise Part Paid. */
export function derivePaymentState(amount: number | null, amountPaid: number | null): PaymentState {
  const paid = amountPaid ?? 0
  if (paid <= 0) return 'Unpaid'
  if (amount !== null && paid + 0.005 >= amount) return 'Paid'
  return 'Part Paid'
}

const PAYMENT_STATUSES = new Set(['unpaid', 'part paid', 'paid'])

export function isPaymentStatus(status: string | null | undefined): boolean {
  return PAYMENT_STATUSES.has(norm(status).toLowerCase())
}

/** Staff or admin may create and edit sales; only admin may void or restore. */
export function canVoidSales(role: string): boolean {
  return role === 'admin'
}

export function canEditSales(role: string): boolean {
  return role === 'admin' || role === 'staff'
}

/** Column headers per category, exactly as in sales_book.xlsx (row 2). */
export const SALES_EXPORT_COLUMNS: Record<SalesCategory, Array<{ header: string; field: string }>> = {
  gutter: [
    { header: 'Date', field: 'sale_date' },
    { header: 'PI Number', field: 'pi_number' },
    { header: 'Name', field: 'customer_name' },
    { header: 'Column1', field: 'customer_phone' },
    { header: 'Item', field: 'product_or_item' },
    { header: 'Colour', field: 'colour' },
    { header: 'Source', field: 'source' },
    { header: 'Qty', field: 'qty' },
    { header: 'List Price', field: 'list_price' },
    { header: 'Discount', field: 'discount' },
    { header: 'Unit Price', field: 'unit_price' },
    { header: 'Amount', field: 'amount' },
    { header: 'Amount Paid', field: 'amount_paid' },
    { header: 'Balance', field: 'balance' },
    { header: 'Paid By', field: 'paid_by' },
    { header: 'Status', field: 'status' },
    { header: 'Sold By', field: 'sold_by' },
    { header: 'Note', field: 'note' },
  ],
  stone: [
    { header: 'Date', field: 'sale_date' },
    { header: 'Name', field: 'customer_name' },
    { header: 'Phone', field: 'customer_phone' },
    { header: 'PI Number', field: 'pi_number' },
    { header: 'Product', field: 'product_or_item' },
    { header: 'Colour', field: 'colour' },
    { header: 'Grade', field: 'grade' },
    { header: 'Source', field: 'source' },
    { header: 'Qty', field: 'qty' },
    { header: 'List Price', field: 'list_price' },
    { header: 'Discount', field: 'discount' },
    { header: 'Unit Price', field: 'unit_price' },
    { header: 'Amount', field: 'amount' },
    { header: 'Amount Paid', field: 'amount_paid' },
    { header: 'Balance', field: 'balance' },
    { header: 'Paid By', field: 'paid_by' },
    { header: 'Status', field: 'status' },
    { header: 'Sold By', field: 'sold_by' },
    { header: 'Note', field: 'note' },
  ],
  aluzinc: [
    { header: 'Date', field: 'sale_date' },
    { header: 'Name', field: 'customer_name' },
    { header: 'Phone', field: 'customer_phone' },
    { header: 'PI Number', field: 'pi_number' },
    { header: 'Product', field: 'product_or_item' },
    { header: 'Colour', field: 'colour' },
    { header: 'Gauge', field: 'grade' },
    { header: 'Source', field: 'source' },
    { header: 'Qty', field: 'qty' },
    { header: 'List Price', field: 'list_price' },
    { header: 'Discount', field: 'discount' },
    { header: 'Unit Price', field: 'unit_price' },
    { header: 'Amount', field: 'amount' },
    { header: 'Amount Paid', field: 'amount_paid' },
    { header: 'Balance', field: 'balance' },
    { header: 'Paid By', field: 'paid_by' },
    { header: 'Status', field: 'status' },
    { header: 'Sold By', field: 'sold_by' },
    { header: 'Note', field: 'note' },
  ],
  aluminium: [
    { header: 'Date', field: 'sale_date' },
    { header: 'Name', field: 'customer_name' },
    { header: 'Phone', field: 'customer_phone' },
    { header: 'PI Number', field: 'pi_number' },
    { header: 'Supplier', field: 'supplier' },
    { header: 'Product', field: 'product_or_item' },
    { header: 'Colour', field: 'colour' },
    { header: 'Grade', field: 'grade' },
    { header: 'Qty', field: 'qty' },
    { header: 'List Price', field: 'list_price' },
    { header: 'Discount', field: 'discount' },
    { header: 'Unit Price', field: 'unit_price' },
    { header: 'Amount', field: 'amount' },
    { header: 'Amount Paid', field: 'amount_paid' },
    { header: 'Balance', field: 'balance' },
    { header: 'Paid By', field: 'paid_by' },
    { header: 'Status', field: 'status' },
    { header: 'Sold By', field: 'sold_by' },
    { header: 'Note', field: 'note' },
  ],
}

export function csvCell(v: unknown): string {
  if (v === null || v === undefined) return ''
  const s = String(v)
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
}

/** DD/MM/YYYY for CSV, matching how dates are written in the sales book. */
export function isoToBookDate(iso: string | null | undefined): string {
  if (!iso) return ''
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso
}

// ---------------------------------------------------------------- record normalization (pure, shared by API + tests)

export interface SalesRecordRow {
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
  voided_at: string | null
  voided_by_username: string | null
  import_source: string | null
  import_notes: string | null
  created_by_user_id: string | null
  created_by_username: string | null
  updated_by_user_id: string | null
  updated_by_username: string | null
  created_at: string
  updated_at: string
}

export type SalesRecordOut = SalesRecordRow & { payment_state: PaymentState }

export function withPaymentState(row: SalesRecordRow): SalesRecordOut {
  return { ...row, payment_state: derivePaymentState(row.amount, row.amount_paid) }
}

export const SALES_EDITABLE_FIELDS = [
  'sale_date',
  'pi_number',
  'invoice_id',
  'customer_name',
  'customer_phone',
  'supplier',
  'product_or_item',
  'colour',
  'grade',
  'source',
  'supplied',
  'qty',
  'list_price',
  'discount',
  'unit_price',
  'amount',
  'amount_paid',
  'balance',
  'paid_by',
  'status',
  'sold_by',
  'note',
  'category',
] as const

type Input = Record<string, unknown>

export class SalesInputError extends Error {}

function has(input: Input, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(input, key) && input[key] !== undefined
}

function textOrNull(v: unknown, max = 500): string | null {
  if (v === null || v === undefined) return null
  const s = String(v).trim()
  if (!s) return null
  return s.slice(0, max)
}

function numberOrNull(v: unknown, label: string, opts: { allowNegative?: boolean } = {}): number | null {
  if (v === null || v === undefined) return null
  if (typeof v === 'string' && v.trim() === '') return null
  const n = typeof v === 'number' ? v : Number(String(v).replace(/,/g, '').trim())
  if (!Number.isFinite(n)) throw new SalesInputError(label + ' must be a number')
  if (!opts.allowNegative && n < 0) throw new SalesInputError(label + ' cannot be negative')
  return Math.round(n * 10000) / 10000
}

function validIsoDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const d = new Date(s + 'T00:00:00Z')
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
}

export interface NormalizedSale {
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
  supplied: string | null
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
}

/**
 * Validates and normalizes a sale row from the client.
 * - For updates, pass the existing row as `existing`; fields missing from the input keep their stored value.
 * - unit_price / amount are recomputed with the sales book formulas unless the client marks them
 *   as manual (unitPriceManual / amountManual) — used when a value was typed over, as staff
 *   sometimes did in Excel.
 * - status: an explicit status is kept; a blank payment status (Unpaid/Part Paid/Paid or empty)
 *   is set from the money. Delivery statuses (Delivered, Installed...) are kept as typed.
 */
export function normalizeSaleInput(
  input: Input,
  existing: SalesRecordRow | null,
  defaults: { today: string; soldBy: string }
): NormalizedSale {
  const pick = (key: string): unknown =>
    has(input, key) ? input[key] : existing ? (existing as unknown as Record<string, unknown>)[key] : undefined

  const categoryRaw = pick('category')
  if (!isSalesCategory(categoryRaw)) {
    throw new SalesInputError('Category must be stone, aluminium, gutter or aluzinc')
  }
  const category = categoryRaw

  let saleDate = textOrNull(pick('sale_date'), 10)
  if (!saleDate && !existing) saleDate = defaults.today
  if (saleDate && !validIsoDate(saleDate)) {
    throw new SalesInputError('Date must be a valid date (YYYY-MM-DD)')
  }

  const product = textOrNull(pick('product_or_item'), 200)
  if (!product) throw new SalesInputError(category === 'gutter' ? 'Item is required' : 'Product is required')

  const qty = numberOrNull(pick('qty'), 'Qty')
  if (qty !== null && qty <= 0) throw new SalesInputError('Qty must be greater than zero')

  const grade = category === 'gutter' ? null : textOrNull(pick('grade'), 100)
  const colour = textOrNull(pick('colour'), 100)

  let listPrice = numberOrNull(pick('list_price'), 'List Price')
  const listPriceProvided = has(input, 'list_price') && listPrice !== null
  if (listPrice === null && !listPriceProvided && (!existing || has(input, 'product_or_item'))) {
    listPrice = lookupSalesListPrice(category, product, grade, colour)
  }

  const discount = numberOrNull(pick('discount'), 'Discount') ?? 0
  const amountPaid = numberOrNull(pick('amount_paid'), 'Amount Paid') ?? 0

  const unitManual = input.unitPriceManual === true
  const amountManual = input.amountManual === true
  const unitOverride = unitManual ? numberOrNull(input.unit_price, 'Unit Price') : null
  if (unitManual && unitOverride === null) throw new SalesInputError('Unit Price must be a number')
  const amountOverride = amountManual ? numberOrNull(input.amount, 'Amount') : null
  if (amountManual && amountOverride === null) throw new SalesInputError('Amount must be a number')

  // Keep a typed-over unit price / amount on edit when the client does not say otherwise
  // and none of the inputs that drive the formula changed.
  let keepUnit: number | null = null
  let keepAmount: number | null = null
  if (existing && !unitManual && input.unitPriceManual === undefined) {
    const auto = computeSaleFigures({
      listPrice: existing.list_price,
      discount: existing.discount,
      qty: existing.qty,
      amountPaid: existing.amount_paid,
    })
    const unchanged =
      !has(input, 'list_price') && !has(input, 'discount') ||
      (listPrice === existing.list_price && discount === (existing.discount ?? 0))
    if (
      existing.unit_price !== null &&
      auto.unitPrice !== null &&
      Math.abs(existing.unit_price - auto.unitPrice) > 0.005 &&
      unchanged
    ) {
      keepUnit = existing.unit_price
    }
    const autoAmt =
      existing.qty !== null && existing.unit_price !== null ? existing.qty * existing.unit_price : null
    if (
      existing.amount !== null &&
      autoAmt !== null &&
      Math.abs(existing.amount - autoAmt) > 0.005 &&
      unchanged &&
      !has(input, 'qty')
    ) {
      keepAmount = existing.amount
    }
  }

  const figures = computeSaleFigures({
    listPrice,
    discount,
    qty,
    amountPaid,
    unitPriceOverride: unitManual ? unitOverride : keepUnit,
    amountOverride: amountManual ? amountOverride : keepAmount,
  })

  const statusProvided = has(input, 'status')
  let status = textOrNull(pick('status'), 50)
  if (statusProvided) {
    if (!status || isPaymentStatus(status)) status = figures.paymentState
  } else if (!existing) {
    status = figures.paymentState
  } else if (!status || isPaymentStatus(status)) {
    status = figures.paymentState
  }

  return {
    category,
    sale_date: saleDate,
    pi_number: textOrNull(pick('pi_number'), 50),
    invoice_id: textOrNull(pick('invoice_id'), 64),
    customer_name: textOrNull(pick('customer_name'), 200),
    customer_phone: textOrNull(pick('customer_phone'), 50),
    supplier: category === 'aluminium' ? textOrNull(pick('supplier'), 100) : null,
    product_or_item: product,
    colour,
    grade,
    source: textOrNull(pick('source'), 50),
    supplied: textOrNull(pick('supplied'), 10) ?? (existing?.supplied ?? null),
    qty,
    list_price: listPrice,
    discount,
    unit_price: figures.unitPrice,
    amount: figures.amount,
    amount_paid: figures.amountPaid,
    balance: figures.balance,
    paid_by: textOrNull(pick('paid_by'), 50),
    status,
    sold_by: textOrNull(pick('sold_by'), 100) ?? (existing ? null : defaults.soldBy),
    note: textOrNull(pick('note'), 2000),
  }
}

/** Field-level diff between the stored row and the new normalized values. */
export function diffSale(
  before: SalesRecordRow,
  after: NormalizedSale
): Record<string, { from: unknown; to: unknown }> {
  const changes: Record<string, { from: unknown; to: unknown }> = {}
  for (const key of SALES_EDITABLE_FIELDS) {
    const a = (before as unknown as Record<string, unknown>)[key] ?? null
    const b = (after as unknown as Record<string, unknown>)[key] ?? null
    const same =
      typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < 0.0001 : String(a) === String(b)
    if (!same) changes[key] = { from: a, to: b }
  }
  return changes
}
