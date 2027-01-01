// Admin-only Stock Book calculations for the staff portal.
// Pure functions with zero imports so unit tests can load this file directly (like ./sales.ts).
//
// Rules copied exactly from the warehouse workbook (verify.xlsx, 22 Dec 2026):
//
// Stone Inventory (per SKU = Product + Colour + Grade, text matched trimmed + case-insensitive):
//   Received = SUM of Stone In qty for the SKU with Date >= Count date   (blank Count date = 0, i.e. all receipts)
//   Sold     = SUM of Stone sales qty for the SKU with Source = "From store" and Date > Count date
//   Current  = Opening + Received - Sold      (blank when Opening is blank)
//   Status   = Opening blank -> "Not counted"; Current <= 0 -> "Out of stock";
//              Current <= Reorder -> "Low stock"; otherwise "In stock"
//   Stock cost = Cost x Current (blank Cost = 0); Stock at selling = Selling x Current (blank Selling = 0)
//
// Gutter Inventory (per SKU = Item; colour matters when Tracks colour = Yes):
//   Received Black = Gutter In for Item + Black, Date > Count date
//                    (+ Item + "N/A" when Tracks colour = No)
//   Received White = Gutter In for Item + White, Date > Count date
//   Sold Black / Sold White = same, from Gutter sales with Source = "From store", Date > Count date
//   Current Black = Opening Black + Received Black - Sold Black (blank Opening counts as 0)
//   Current White = Opening White + Received White - Sold White
//   Current Total = Current Black + Current White
//   Status   = Tracks colour No: Current Total <= 0 -> "Out of stock"; <= Reorder -> "Low stock"; otherwise "In stock"
//              Tracks colour Yes: Black or White <= 0 -> "Out of stock"; Black or White <= Reorder -> "Low stock";
//              otherwise "In stock" (user request, 29 Dec 2026)
//              (both openings blank -> "Not counted")
//
// Aluminium sales never deduct stock. "Bought in" (and blank Source) never deducts stock.
// Voided sales and voided stock-in rows are ignored.

export type StockStatus = 'Not counted' | 'Out of stock' | 'Low stock' | 'In stock'
export const STOCK_STATUSES: StockStatus[] = ['Out of stock', 'Low stock', 'In stock', 'Not counted']

export interface StoneInventoryRow {
  id: string
  sku: string
  product: string
  colour: string | null
  grade: string | null
  unit: string | null
  opening_qty: number | null
  reorder_level: number | null
  cost_price: number | null
  selling_price: number | null
  count_date: string | null
  notes: string | null
  updated_by_username?: string | null
  updated_at?: string | null
}

export interface GutterInventoryRow {
  id: string
  sku: string
  item: string
  tracks_colour: number
  unit: string | null
  opening_black: number | null
  opening_white: number | null
  reorder_level: number | null
  cost_price: number | null
  selling_price: number | null
  count_date: string | null
  notes: string | null
  updated_by_username?: string | null
  updated_at?: string | null
}

/** Alu Zinc inventory uses the same per-SKU layout (Product + Colour + Gauge) and rules as Stone. */
export type AluzincInventoryRow = StoneInventoryRow
export type AluzincStockInRow = StoneStockInRow
export type AluzincStockLine = StoneStockLine

export interface StoneStockInRow {
  id: string
  entry_date: string
  supplier: string | null
  product: string
  colour: string | null
  grade: string | null
  qty: number
  unit_cost: number | null
  line_total: number | null
  notes: string | null
  is_voided: number
  void_reason?: string | null
  created_by_username?: string | null
  created_at?: string | null
}

export interface GutterStockInRow {
  id: string
  entry_date: string
  supplier: string | null
  item: string
  colour: string | null
  qty: number
  unit_cost: number | null
  line_total: number | null
  notes: string | null
  is_voided: number
  void_reason?: string | null
  created_by_username?: string | null
  created_at?: string | null
}

/** A sale line that can deduct stock (from the warehouse ledger or from portal-entered sales). */
export interface StockSaleRow {
  id: string
  category: string
  sale_date: string | null
  pi_number?: string | null
  customer_name?: string | null
  product_or_item: string | null
  colour: string | null
  grade: string | null
  source: string | null
  supplied?: string | null
  qty: number | null
  is_voided: number
  /** 'warehouse' = reconciled warehouse workbook ledger; 'portal' = recorded in the staff portal */
  origin?: 'warehouse' | 'portal'
}

export interface StoneStockLine extends StoneInventoryRow {
  received: number
  sold: number
  current: number | null
  status: StockStatus
  stock_cost: number | null
  stock_at_selling: number | null
}

export interface GutterStockLine extends GutterInventoryRow {
  received_black: number
  received_white: number
  sold_black: number
  sold_white: number
  current_black: number
  current_white: number
  current_total: number | null
  status: StockStatus
  status_detail?: string
  stock_cost: number | null
  stock_at_selling: number | null
}

export interface UnmatchedSale {
  id: string
  origin: 'warehouse' | 'portal'
  category: string
  sale_date: string | null
  pi_number: string | null
  customer_name: string | null
  product_or_item: string | null
  colour: string | null
  grade: string | null
  qty: number | null
  reason: string
}

export interface StockSummary {
  totalStockCost: number
  totalStockAtSelling: number
  stoneStockCost: number
  stoneStockAtSelling: number
  gutterStockCost: number
  gutterStockAtSelling: number
  aluzincStockCost: number
  aluzincStockAtSelling: number
  aluzincBundles: number
  stoneSqm: number
  flatsheetPcs: number
  gutterPcs: number
  outOfStock: number
  lowStock: number
  inStock: number
  notCounted: number
  skuCount: number
}

export function normText(v: unknown): string {
  return String(v ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

export function isFromStore(source: unknown): boolean {
  return normText(source) === 'from store'
}

export function isSuppliedSale(supplied: unknown): boolean {
  const s = normText(supplied)
  return s === '' || s === 'yes'
}

function num(v: unknown): number {
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : 0
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000
}

/** Blank count date behaves like Excel N(blank) = 0, so every dated row passes the comparison. */
function countCutoff(countDate: string | null | undefined): string {
  const s = String(countDate ?? '').trim()
  return s ? s.slice(0, 10) : '0000-00-00'
}

function isoDate(v: string | null | undefined): string {
  return String(v ?? '').trim().slice(0, 10)
}

export function stoneStatus(opening: number | null, current: number | null, reorder: number | null): StockStatus {
  if (opening === null || opening === undefined) return 'Not counted'
  const cur = num(current)
  if (cur <= 0) return 'Out of stock'
  if (reorder !== null && reorder !== undefined && cur <= reorder) return 'Low stock'
  return 'In stock'
}

export function gutterStatus(
  openingBlack: number | null,
  openingWhite: number | null,
  currentTotal: number | null,
  reorder: number | null
): StockStatus {
  if ((openingBlack === null || openingBlack === undefined) && (openingWhite === null || openingWhite === undefined)) {
    return 'Not counted'
  }
  const cur = num(currentTotal)
  if (cur <= 0) return 'Out of stock'
  if (reorder !== null && reorder !== undefined && cur <= reorder) return 'Low stock'
  return 'In stock'
}

export function gutterColourStatus(
  openingBlack: number | null,
  openingWhite: number | null,
  currentBlack: number | null,
  currentWhite: number | null,
  reorder: number | null
): { status: StockStatus; status_detail: string } {
  if ((openingBlack === null || openingBlack === undefined) && (openingWhite === null || openingWhite === undefined)) {
    return { status: 'Not counted', status_detail: 'Not counted' }
  }
  const out: string[] = []
  const low: string[] = []
  for (const [colour, value] of [['Black', currentBlack], ['White', currentWhite]] as [string, number | null][]) {
    const cur = num(value)
    if (cur <= 0) out.push(colour)
    else if (reorder !== null && reorder !== undefined && cur <= reorder) low.push(colour)
  }
  if (out.length) {
    const label = 'Out of stock (' + out.join(' & ') + ')'
    return { status: 'Out of stock', status_detail: low.length ? label + ', Low (' + low.join(' & ') + ')' : label }
  }
  if (low.length) return { status: 'Low stock', status_detail: 'Low stock (' + low.join(' & ') + ')' }
  return { status: 'In stock', status_detail: 'In stock' }
}

function gutterStatusFields(
  row: GutterInventoryRow,
  tracks: boolean,
  currentBlack: number,
  currentWhite: number,
  currentTotal: number | null
): { status: StockStatus; status_detail: string } {
  if (tracks) return gutterColourStatus(row.opening_black, row.opening_white, currentBlack, currentWhite, row.reorder_level)
  const status = gutterStatus(row.opening_black, row.opening_white, currentTotal, row.reorder_level)
  return { status, status_detail: status }
}

/** Alternate names staff use for Stone products. Used only for stock matching; saved names stay unchanged. */
const STONE_ALIASES: ReadonlyMap<string, string> = new Map([
  ['ridge cap', 'gerard ridges'],
  ['ridge caps', 'gerard ridges'],
])

function stoneProductName(product: unknown): string {
  const n = normText(product)
  return STONE_ALIASES.get(n) ?? n
}

function rawStoneKey(product: unknown, colour: unknown, grade: unknown): string {
  return normText(product) + '|' + normText(colour) + '|' + normText(grade)
}

function stoneKey(product: unknown, colour: unknown, grade: unknown): string {
  return stoneProductName(product) + '|' + normText(colour) + '|' + normText(grade)
}

export function computeStoneInventory(
  inventory: StoneInventoryRow[],
  stockIn: StoneStockInRow[],
  sales: StockSaleRow[]
): StoneStockLine[] {
  return computeProductInventory(inventory, stockIn, sales, stoneKey)
}

function computeProductInventory(
  inventory: StoneInventoryRow[],
  stockIn: StoneStockInRow[],
  sales: StockSaleRow[],
  stoneKey: (product: unknown, colour: unknown, grade: unknown) => string
): StoneStockLine[] {
  const receipts = stockIn.filter((r) => !r.is_voided)
  const sold = sales.filter(
    (s) => !s.is_voided && isSuppliedSale(s.supplied) && s.category === 'stone' && isFromStore(s.source)
  )
  return inventory.map((row) => {
    const key = stoneKey(row.product, row.colour, row.grade)
    const cutoff = countCutoff(row.count_date)
    let received = 0
    for (const r of receipts) {
      if (stoneKey(r.product, r.colour, r.grade) !== key) continue
      if (isoDate(r.entry_date) >= cutoff) received += num(r.qty)
    }
    let soldQty = 0
    for (const s of sold) {
      if (stoneKey(s.product_or_item, s.colour, s.grade) !== key) continue
      if (isoDate(s.sale_date) > cutoff) soldQty += num(s.qty)
    }
    const opening = row.opening_qty === null || row.opening_qty === undefined ? null : num(row.opening_qty)
    const current = opening === null ? null : round3(opening + received - soldQty)
    const stockCost = current === null ? null : round3(num(row.cost_price) * current)
    const stockSelling = current === null ? 0 : round3(num(row.selling_price) * current)
    return {
      ...row,
      received: round3(received),
      sold: round3(soldQty),
      current,
      status: stoneStatus(opening, current, row.reorder_level),
      stock_cost: stockCost,
      stock_at_selling: stockSelling,
    }
  })
}

/**
 * Alu Zinc Inventory (per SKU = Product + Colour + Gauge): identical rules to Stone Inventory,
 * counting only sales in the 'aluzinc' sales category with Source = "From store".
 */
export function computeAluzincInventory(
  inventory: AluzincInventoryRow[],
  stockIn: AluzincStockInRow[],
  sales: StockSaleRow[]
): AluzincStockLine[] {
  const mapped = sales
    .filter((s) => s.category === 'aluzinc')
    .map((s) => ({ ...s, category: 'stone' }))
  return computeProductInventory(inventory, stockIn, mapped, rawStoneKey)
}


/**
 * Accessories (AC-* SKUs) live in the Gutter & Accessories stock table, but staff often log them
 * on a Stone-coated sale (e.g. Gerard nails, Sunbreaker, Abro Roof Cement on a stone order).
 * Names used on the stone-coated price list / proforma are mapped to the stock item name here.
 * Keys and values are normalised (normText).
 */
const ACCESSORY_ALIASES: Record<string, string> = {
  'gerard/stone-coated nail': 'gerard nail',
  'gerard/stone coated nail': 'gerard nail',
  'gerard stone-coated nail': 'gerard nail',
  'stone-coated nail': 'gerard nail',
  'gerard nails': 'gerard nail',
  'sunbreaker (blade)': 'sunbreaker',
  'sunbreaker blade': 'sunbreaker',

  // WC-07
  'outer corner': 'outside',
  'outer corners': 'outside',
  'outside corner': 'outside',
  'outside corners': 'outside',

  // WC-08
  'inner corner': 'inside',
  'inner corners': 'inside',
  'inside corner': 'inside',
  'inside corners': 'inside',

  // AC-11
  'tonado nail': 'tornado nail',
  'tonado nails': 'tornado nail',
  'tornado nails': 'tornado nail',
}

/** Normalised Gutter & Accessories item name for a sale's product/item, resolving accessory aliases. */
export function accessoryItemName(name: unknown): string {
  const n = normText(name)
  return ACCESSORY_ALIASES[n] ?? n
}

function isAccessorySku(row: GutterInventoryRow): boolean {
  return normText(row.sku).startsWith('ac-')
}

export interface OwnCategoryInventory {
  stone?: StoneInventoryRow[]
  aluzinc?: AluzincInventoryRow[]
}

/**
 * "From store" sales logged outside the Gutter category that deduct from Gutter & Accessories stock.
 * A sale qualifies when it is not voided, its product name is not a product of its own category's
 * inventory (so it can never be deducted twice), and its name (after accessory alias
 * normalisation) matches a Gutter & Accessories item. Stone sales may match any Gutter &
 * Accessories item; other categories (Alu Zinc, Aluminium) only match AC-* accessory SKUs.
 * Returns the original sale rows (matched by object identity in findUnmatchedSales).
 */
export function crossCategoryGutterSales(
  gutter: GutterInventoryRow[],
  sales: StockSaleRow[],
  own: OwnCategoryInventory = {}
): StockSaleRow[] {
  const items = new Map<string, GutterInventoryRow>()
  for (const r of gutter) items.set(accessoryItemName(r.item), r)
  const stoneProducts = new Set((own.stone ?? []).map((r) => stoneProductName(r.product)))
  const aluzincProducts = new Set((own.aluzinc ?? []).map((r) => normText(r.product)))
  const out: StockSaleRow[] = []
  for (const s of sales) {
    if (s.is_voided || !isSuppliedSale(s.supplied) || !isFromStore(s.source) || s.category === 'gutter') continue
    if (s.category !== 'stone' && s.category !== 'aluzinc' && s.category !== 'aluminium') continue
    const ownName = normText(s.product_or_item)
    if (s.category === 'stone' && stoneProducts.has(stoneProductName(ownName))) continue
    if (s.category === 'aluzinc' && aluzincProducts.has(ownName)) continue
    const sku = items.get(accessoryItemName(s.product_or_item))
    if (!sku) continue
    if (s.category !== 'stone' && !isAccessorySku(sku)) continue
    out.push(s)
  }
  return out
}

export function computeGutterInventory(
  inventory: GutterInventoryRow[],
  stockIn: GutterStockInRow[],
  sales: StockSaleRow[],
  own: OwnCategoryInventory = {}
): GutterStockLine[] {
  const receipts = stockIn.filter((r) => !r.is_voided)
  const sold = [
    ...sales.filter((s) => !s.is_voided && isSuppliedSale(s.supplied) && s.category === 'gutter' && isFromStore(s.source)),
    ...crossCategoryGutterSales(inventory, sales, own),
  ]
  return inventory.map((row) => {
    const item = accessoryItemName(row.item)
    const tracks = Number(row.tracks_colour) === 1
    const cutoff = countCutoff(row.count_date)
    const blackColours = tracks ? ['black'] : ['black', 'n/a', '']
    const inBlackColours = (c: unknown) => blackColours.includes(normText(c))

    let receivedBlack = 0
    let receivedWhite = 0
    for (const r of receipts) {
      if (accessoryItemName(r.item) !== item) continue
      if (!(isoDate(r.entry_date) > cutoff)) continue
      if (inBlackColours(r.colour)) receivedBlack += num(r.qty)
      else if (normText(r.colour) === 'white') receivedWhite += num(r.qty)
    }
    let soldBlack = 0
    let soldWhite = 0
    for (const s of sold) {
      if (accessoryItemName(s.product_or_item) !== item) continue
      if (!(isoDate(s.sale_date) > cutoff)) continue
      if (inBlackColours(s.colour)) soldBlack += num(s.qty)
      else if (normText(s.colour) === 'white') soldWhite += num(s.qty)
      else if (!tracks && item === 'tornado nail' && s.category !== 'gutter') soldBlack += num(s.qty)
    }
    const ob = row.opening_black === null || row.opening_black === undefined ? 0 : num(row.opening_black)
    const ow = row.opening_white === null || row.opening_white === undefined ? 0 : num(row.opening_white)
    const currentBlack = round3(ob + receivedBlack - soldBlack)
    const currentWhite = round3(ow + receivedWhite - soldWhite)
    const notCounted =
      (row.opening_black === null || row.opening_black === undefined) &&
      (row.opening_white === null || row.opening_white === undefined)
    const currentTotal = notCounted ? null : round3(currentBlack + currentWhite)
    return {
      ...row,
      received_black: round3(receivedBlack),
      received_white: round3(receivedWhite),
      sold_black: round3(soldBlack),
      sold_white: round3(soldWhite),
      current_black: currentBlack,
      current_white: currentWhite,
      current_total: currentTotal,
      ...gutterStatusFields(row, tracks, currentBlack, currentWhite, currentTotal),
      stock_cost: currentTotal === null ? null : round3(num(row.cost_price) * currentTotal),
      stock_at_selling: currentTotal === null ? null : round3(num(row.selling_price) * currentTotal),
    }
  })
}

/**
 * "From store" stone/gutter sales that do not line up with any SKU, so Admin can see
 * deductions that silently did not happen. Sales dated on/before the matched item's
 * count date are ignored (they are already inside the physical count).
 */
export function findUnmatchedSales(
  stone: StoneInventoryRow[],
  gutter: GutterInventoryRow[],
  sales: StockSaleRow[],
  aluzinc: AluzincInventoryRow[] = []
): UnmatchedSale[] {
  const aluzincKeys = new Set(aluzinc.map((r) => rawStoneKey(r.product, r.colour, r.grade)))
  const stoneKeys = new Set(stone.map((r) => stoneKey(r.product, r.colour, r.grade)))
  const stoneProducts = new Map<string, StoneInventoryRow[]>()
  for (const r of stone) {
    const p = stoneProductName(r.product)
    stoneProducts.set(p, [...(stoneProducts.get(p) || []), r])
  }
  const gutterItems = new Map<string, GutterInventoryRow>()
  for (const r of gutter) gutterItems.set(accessoryItemName(r.item), r)

  const crossIds = new Set(crossCategoryGutterSales(gutter, sales, { stone, aluzinc }))
  const out: UnmatchedSale[] = []
  for (const s of sales) {
    if (s.is_voided || !isSuppliedSale(s.supplied) || !isFromStore(s.source)) continue
    if (s.category !== 'stone' && s.category !== 'gutter' && s.category !== 'aluzinc') continue
    const date = isoDate(s.sale_date)
    let reason: string | null = null
    let cutoff = '0000-00-00'
    if (s.category === 'aluzinc') {
      if (aluzincKeys.has(rawStoneKey(s.product_or_item, s.colour, s.grade))) continue
      if (crossIds.has(s)) continue
      reason = 'Product / Colour / Gauge does not match any Alu Zinc SKU'
      cutoff = aluzinc.map((r) => countCutoff(r.count_date)).sort()[0] ?? '0000-00-00'
    } else if (s.category === 'stone') {
      if (stoneKeys.has(stoneKey(s.product_or_item, s.colour, s.grade))) continue
      if (crossIds.has(s)) continue
      const sameProduct = stoneProducts.get(stoneProductName(s.product_or_item)) || []
      reason = sameProduct.length
        ? 'Product exists but Colour/Grade does not match any Stone SKU'
        : 'Product does not match any Stone SKU'
      // Use the earliest count date among SKUs of the same product (or across all stone SKUs).
      const pool = sameProduct.length ? sameProduct : stone
      cutoff = pool.map((r) => countCutoff(r.count_date)).sort()[0] ?? '0000-00-00'
    } else {
      const sku = gutterItems.get(accessoryItemName(s.product_or_item))
      if (!sku) {
        reason = 'Item does not match any Gutter SKU'
        cutoff = gutter.map((r) => countCutoff(r.count_date)).sort()[0] ?? '0000-00-00'
      } else {
        cutoff = countCutoff(sku.count_date)
        const c = normText(s.colour)
        if (Number(sku.tracks_colour) === 1 && c !== 'black' && c !== 'white') {
          reason = 'Colour is not Black or White, so it was not deducted from ' + sku.sku
        } else {
          continue
        }
      }
    }
    if (!(date > cutoff)) continue
    out.push({
      id: s.id,
      origin: s.origin ?? 'warehouse',
      category: s.category,
      sale_date: s.sale_date,
      pi_number: s.pi_number ?? null,
      customer_name: s.customer_name ?? null,
      product_or_item: s.product_or_item,
      colour: s.colour,
      grade: s.grade,
      qty: s.qty,
      reason,
    })
  }
  return out.sort((a, b) => String(b.sale_date ?? '').localeCompare(String(a.sale_date ?? '')))
}

export function summarizeStock(
  stone: StoneStockLine[],
  gutter: GutterStockLine[],
  aluzinc: AluzincStockLine[] = []
): StockSummary {
  const sum = (xs: Array<number | null>) => round3(xs.reduce<number>((a, b) => a + num(b), 0))
  const stoneStockCost = sum(stone.map((r) => r.stock_cost))
  const gutterStockCost = sum(gutter.map((r) => r.stock_cost))
  const stoneStockAtSelling = sum(stone.map((r) => r.stock_at_selling))
  const gutterStockAtSelling = sum(gutter.map((r) => r.stock_at_selling))
  const aluzincStockCost = sum(aluzinc.map((r) => r.stock_cost))
  const aluzincStockAtSelling = sum(aluzinc.map((r) => r.stock_at_selling))
  const statuses = [...stone.map((r) => r.status), ...gutter.map((r) => r.status), ...aluzinc.map((r) => r.status)]
  const count = (st: StockStatus) => statuses.filter((s) => s === st).length
  return {
    totalStockCost: round3(stoneStockCost + gutterStockCost + aluzincStockCost),
    totalStockAtSelling: round3(stoneStockAtSelling + gutterStockAtSelling + aluzincStockAtSelling),
    stoneStockCost,
    stoneStockAtSelling,
    gutterStockCost,
    gutterStockAtSelling,
    aluzincStockCost,
    aluzincStockAtSelling,
    aluzincBundles: sum(aluzinc.map((r) => r.current)),
    stoneSqm: sum(stone.filter((r) => normText(r.unit) === 'sqm').map((r) => r.current)),
    flatsheetPcs: sum(stone.filter((r) => normText(r.unit) === 'pc').map((r) => r.current)),
    gutterPcs: sum(gutter.map((r) => r.current_total)),
    outOfStock: count('Out of stock'),
    lowStock: count('Low stock'),
    inStock: count('In stock'),
    notCounted: count('Not counted'),
    skuCount: statuses.length,
  }
}

export function csvCell(v: unknown): string {
  if (v === null || v === undefined) return ''
  const s = String(v)
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
}

// ------------------------------------------------------------ input validation (pure)

export class StockInputError extends Error {}

export function parseIsoDate(v: unknown, label = 'Date'): string {
  const s = String(v ?? '').trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new StockInputError(label + ' must be YYYY-MM-DD')
  const d = new Date(s + 'T00:00:00Z')
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) throw new StockInputError(label + ' is not a real date')
  return s
}

export function parseNumber(v: unknown, label: string, opts: { required?: boolean; min?: number } = {}): number | null {
  if (v === null || v === undefined || String(v).trim() === '') {
    if (opts.required) throw new StockInputError(label + ' is required')
    return null
  }
  const n = typeof v === 'number' ? v : Number(String(v).replace(/,/g, '').trim())
  if (!Number.isFinite(n)) throw new StockInputError(label + ' must be a number')
  if (opts.min !== undefined && n < opts.min) throw new StockInputError(label + ' must be at least ' + opts.min)
  return Math.round(n * 1000) / 1000
}

export function cleanText(v: unknown, max = 500): string | null {
  if (v === null || v === undefined) return null
  const s = String(v).replace(/\s+/g, ' ').trim()
  if (!s) return null
  return s.slice(0, max)
}

export type StockCategory = 'stone' | 'gutter' | 'aluzinc'
export const STOCK_CATEGORIES: StockCategory[] = ['stone', 'gutter', 'aluzinc']
export function isStockCategory(v: unknown): v is StockCategory {
  return v === 'stone' || v === 'gutter' || v === 'aluzinc'
}

export interface NormalizedStockIn {
  category: StockCategory
  entry_date: string
  supplier: string | null
  product_or_item: string
  colour: string | null
  grade: string | null
  qty: number
  unit_cost: number | null
  line_total: number | null
  notes: string | null
}

export function normalizeStockInInput(body: Record<string, unknown>): NormalizedStockIn {
  const category = normText(body.category)
  if (!isStockCategory(category)) throw new StockInputError('Category must be stone, gutter or aluzinc')
  const product = cleanText(body.product_or_item ?? body.product ?? body.item, 200)
  if (!product) throw new StockInputError(category === 'stone' ? 'Product is required' : 'Item is required')
  const qty = parseNumber(body.qty, 'Quantity', { required: true }) as number
  if (qty === 0) throw new StockInputError('Quantity cannot be 0')
  const unitCost = parseNumber(body.unit_cost, 'Unit cost', { min: 0 })
  let colour = cleanText(body.colour, 100)
  if (category === 'gutter') {
    const c = normText(colour)
    if (c === 'black') colour = 'Black'
    else if (c === 'white') colour = 'White'
    else if (c === '' || c === 'n/a' || c === 'na') colour = 'N/A'
    else throw new StockInputError('Gutter colour must be Black, White or N/A')
  }
  return {
    category,
    entry_date: parseIsoDate(body.entry_date ?? body.date),
    supplier: cleanText(body.supplier, 200),
    product_or_item: product,
    colour,
    grade: category === 'stone' || category === 'aluzinc' ? cleanText(body.grade, 50) : null,
    qty,
    unit_cost: unitCost,
    line_total: unitCost === null ? null : Math.round(qty * unitCost * 100) / 100,
    notes: cleanText(body.notes, 2000),
  }
}

export function normalizeSkuInput(body: Record<string, unknown>, partial: boolean): Record<string, unknown> {
  const category = normText(body.category)
  if (!partial && !isStockCategory(category)) throw new StockInputError('Category must be stone, gutter or aluzinc')
  const out: Record<string, unknown> = {}
  const has = (k: string) => Object.prototype.hasOwnProperty.call(body, k)
  if (!partial) {
    const sku = cleanText(body.sku, 40)
    if (!sku) throw new StockInputError('SKU is required')
    out.sku = sku.toUpperCase()
  }
  if (category === 'stone' || category === 'aluzinc' || has('product')) {
    if (!partial || has('product')) {
      const p = cleanText(body.product, 200)
      if (!p && !partial) throw new StockInputError('Product is required')
      if (p) out.product = p
    }
  }
  if (category === 'gutter' || has('item')) {
    if (!partial || has('item')) {
      const p = cleanText(body.item, 200)
      if (!p && !partial) throw new StockInputError('Item is required')
      if (p) out.item = p
    }
  }
  if (has('colour') || (!partial && (category === 'stone' || category === 'aluzinc'))) out.colour = cleanText(body.colour, 100)
  if (has('grade') || (!partial && (category === 'stone' || category === 'aluzinc'))) out.grade = cleanText(body.grade, 50)
  if (has('unit') || !partial) out.unit = cleanText(body.unit, 30)
  if (has('tracks_colour')) {
    const t = body.tracks_colour
    out.tracks_colour = t === true || t === 1 || normText(t) === 'yes' || normText(t) === '1' ? 1 : 0
  } else if (!partial && category === 'gutter') out.tracks_colour = 1
  for (const k of ['opening_qty', 'opening_black', 'opening_white']) {
    if (has(k)) out[k] = parseNumber(body[k], k.replace(/_/g, ' '))
  }
  for (const k of ['reorder_level', 'cost_price', 'selling_price']) {
    if (has(k) || !partial) out[k] = parseNumber(body[k], k.replace(/_/g, ' '), { min: 0 })
  }
  if (has('count_date') || !partial) {
    const c = body.count_date
    out.count_date = c === null || c === undefined || String(c).trim() === '' ? null : parseIsoDate(c, 'Count date')
  }
  if (has('notes') || !partial) out.notes = cleanText(body.notes, 4000)
  if (!partial) out.category = category
  return out
}
