import assert from 'node:assert/strict'
import test from 'node:test'
import {
  accessoryItemName,
  computeAluzincInventory,
  computeGutterInventory,
  computeStoneInventory,
  findUnmatchedSales,
  type AluzincInventoryRow,
  type GutterInventoryRow,
  type StockSaleRow,
  type StoneInventoryRow,
} from '../src/lib/staff/stock.ts'

const stone = (o: Partial<StoneInventoryRow>): StoneInventoryRow => ({
  id: 'ST-10', sku: 'ST-10', product: 'Milano', colour: 'Black', grade: '0.55mm', unit: 'sqm',
  opening_qty: 1380, reorder_level: 50, cost_price: 4000, selling_price: 5000, count_date: null, notes: null, ...o,
})
const gutter = (o: Partial<GutterInventoryRow>): GutterInventoryRow => ({
  id: 'AC-01', sku: 'AC-01', item: 'Wire', tracks_colour: 0, unit: 'pc',
  opening_black: 10, opening_white: 0, reorder_level: 5, cost_price: 100, selling_price: 150, count_date: '2026-12-22', notes: null, ...o,
})
const sale = (o: Partial<StockSaleRow>): StockSaleRow => ({
  id: Math.random().toString(36).slice(2), category: 'stone', sale_date: '2026-12-23', product_or_item: 'Milano',
  colour: 'Black', grade: '0.55mm', source: 'From store', qty: 10, is_voided: 0, origin: 'portal', ...o,
})

const stoneInv = [
  stone({}),
  stone({ id: 'ST-23', sku: 'ST-23', product: 'Gerard Ridges', unit: 'pc', opening_qty: 204, count_date: '2026-12-23' }),
  stone({ id: 'ST-24', sku: 'ST-24', product: 'Bargeboard', unit: 'pc', opening_qty: 10, count_date: '2026-12-23' }),
]
const gutterInv = [
  gutter({ id: 'WC-01', sku: 'WC-01', item: 'Gutter', tracks_colour: 1, opening_black: 16, opening_white: 55 }),
  gutter({ id: 'AC-03', sku: 'AC-03', item: 'Abro Roof Cement', opening_black: 6 }),
  gutter({ id: 'AC-04', sku: 'AC-04', item: 'Sunbreaker', opening_black: 25 }),
  gutter({ id: 'AC-09', sku: 'AC-09', item: 'Gerard Nail', opening_black: 398 }),
  gutter({ id: 'AC-10', sku: 'AC-10', item: 'Screw', opening_black: 15 }),
]
const aluzincInv: AluzincInventoryRow[] = [
  stone({ id: 'AZ-01', sku: 'AZ-01', product: 'Alu Zinc', colour: 'Black', grade: '0.20mm', unit: 'bundle', opening_qty: 10 }),
]
const own = { stone: stoneInv, aluzinc: aluzincInv }

// Ms Modupe PI #38003 accessory lines, logged under Stone sales.
const modupe = [
  sale({ id: 'm1', product_or_item: 'Gerard/Stone-coated Nail', grade: null, qty: 7 }),
  sale({ id: 'm2', product_or_item: 'Sunbreaker', grade: null, qty: 2 }),
  sale({ id: 'm3', product_or_item: 'Abro Roof Cement', grade: null, qty: 2 }),
]
const modupeStone = [
  sale({ id: 's1', sale_date: '2026-12-24', product_or_item: 'Milano', qty: 360 }),
  sale({ id: 's2', sale_date: '2026-12-24', product_or_item: 'Gerard Ridges', qty: 36 }),
  sale({ id: 's3', sale_date: '2026-12-24', product_or_item: 'Bargeboard', qty: 4 }),
]

const bySku = <T extends { sku: string }>(rows: T[], sku: string) => rows.find((r) => r.sku === sku)!

test('accessory aliases resolve to Gutter & Accessories item names', () => {
  assert.equal(accessoryItemName('Gerard/Stone-coated Nail'), 'gerard nail')
  assert.equal(accessoryItemName('  sunbreaker (blade) '), 'sunbreaker')
  assert.equal(accessoryItemName('Abro Roof Cement'), 'abro roof cement')
  assert.equal(accessoryItemName('Milano'), 'milano')
})

test('stone sales of accessories deduct from Gutter & Accessories (AC-09, AC-04, AC-03)', () => {
  const sales = [...modupe, ...modupeStone]
  const g = computeGutterInventory(gutterInv, [], sales, own)
  assert.equal(bySku(g, 'AC-09').sold_black, 7)
  assert.equal(bySku(g, 'AC-09').current_total, 391)
  assert.equal(bySku(g, 'AC-04').sold_black, 2)
  assert.equal(bySku(g, 'AC-04').current_total, 23)
  assert.equal(bySku(g, 'AC-03').sold_black, 2)
  assert.equal(bySku(g, 'AC-03').current_total, 4)
  assert.equal(bySku(g, 'WC-01').current_total, 71)

  // Stone SKUs are unchanged by the accessory lines and still deduct normally.
  const st = computeStoneInventory(stoneInv, [], sales)
  assert.equal(bySku(st, 'ST-10').current, 1020)
  assert.equal(bySku(st, 'ST-23').current, 168)
  assert.equal(bySku(st, 'ST-24').current, 6)
})

test('Sunbreaker (Blade) on a stone sale deducts from AC-04; accessory alias on a gutter sale also deducts', () => {
  const g = computeGutterInventory(
    gutterInv,
    [],
    [
      sale({ product_or_item: 'Sunbreaker (Blade)', grade: null, qty: 3 }),
      sale({ category: 'gutter', product_or_item: 'Gerard/Stone-coated Nail', colour: 'N/A', grade: null, qty: 5 }),
    ],
    own
  )
  assert.equal(bySku(g, 'AC-04').current_total, 22)
  assert.equal(bySku(g, 'AC-09').current_total, 393)
})

test('cross-category accessory sales respect each SKU count date (strictly after)', () => {
  const g = computeGutterInventory(
    gutterInv,
    [],
    [
      sale({ product_or_item: 'Gerard/Stone-coated Nail', grade: null, qty: 7, sale_date: '2026-12-22' }),
      sale({ product_or_item: 'Sunbreaker', grade: null, qty: 2, sale_date: '2026-12-21' }),
      sale({ product_or_item: 'Abro Roof Cement', grade: null, qty: 2, sale_date: '2026-12-23' }),
    ],
    own
  )
  assert.equal(bySku(g, 'AC-09').current_total, 398)
  assert.equal(bySku(g, 'AC-04').current_total, 25)
  assert.equal(bySku(g, 'AC-03').current_total, 4)
})

test('cross-category accessory sales: Bought in, blank source and voided rows do not deduct', () => {
  const g = computeGutterInventory(
    gutterInv,
    [],
    [
      sale({ product_or_item: 'Sunbreaker', grade: null, qty: 2, source: 'Bought in' }),
      sale({ product_or_item: 'Sunbreaker', grade: null, qty: 2, source: null }),
      sale({ product_or_item: 'Sunbreaker', grade: null, qty: 2, is_voided: 1 }),
    ],
    own
  )
  assert.equal(bySku(g, 'AC-04').current_total, 25)
})

test('accessory lines logged on stone sales are not reported as unmatched', () => {
  const u = findUnmatchedSales(
    stoneInv,
    gutterInv,
    [
      ...modupe,
      ...modupeStone,
      sale({ id: 'b', product_or_item: 'Sunbreaker (Blade)', grade: null, qty: 1 }),
      sale({ id: 'old', product_or_item: 'Gerard/Stone-coated Nail', grade: null, qty: 1, sale_date: '2026-12-22' }),
      sale({ id: 'x', product_or_item: 'Mystery Tile', qty: 1 }),
    ],
    aluzincInv
  )
  assert.deepEqual(u.map((x) => x.product_or_item), ['Mystery Tile'])
})

test('no double deduction: a stone product name is never also taken from Gutter & Accessories', () => {
  const clash = [...gutterInv, gutter({ id: 'AC-99', sku: 'AC-99', item: 'Milano', opening_black: 50 }) ]
  const sales = [sale({ product_or_item: 'Milano', qty: 10 })]
  const g = computeGutterInventory(clash, [], sales, { stone: stoneInv })
  assert.equal(bySku(g, 'AC-99').current_total, 50)
  assert.equal(bySku(computeStoneInventory(stoneInv, [], sales), 'ST-10').sold, 10)
  // Without the stone list, the sale still only matches by name; callers pass the stone list (stock-db).
})

test('Alu Zinc sales deduct accessories only, never gutter fittings, and never twice', () => {
  const sales = [
    sale({ category: 'aluzinc', product_or_item: 'Screw', colour: 'N/A', grade: null, qty: 3 }),
    sale({ category: 'aluzinc', product_or_item: 'Gutter', colour: 'Black', grade: null, qty: 3 }),
    sale({ category: 'aluzinc', product_or_item: 'Alu Zinc', colour: 'Black', grade: '0.20mm', qty: 2 }),
  ]
  const g = computeGutterInventory(gutterInv, [], sales, own)
  assert.equal(bySku(g, 'AC-10').current_total, 12)
  assert.equal(bySku(g, 'WC-01').current_total, 71)
  assert.equal(bySku(computeAluzincInventory(aluzincInv, [], sales), 'AZ-01').current, 8)
  const u = findUnmatchedSales(stoneInv, gutterInv, sales, aluzincInv)
  assert.deepEqual(u.map((x) => x.product_or_item), ['Gutter'])
})

test('existing gutter-category deductions are unchanged by cross-category matching', () => {
  const g = computeGutterInventory(
    gutterInv,
    [],
    [
      sale({ category: 'gutter', product_or_item: 'Gerard Nail', colour: 'Black', grade: null, qty: 8 }),
      sale({ category: 'gutter', product_or_item: 'Gutter', colour: 'White', grade: null, qty: 5 }),
      ...modupeStone,
    ],
    own
  )
  assert.equal(bySku(g, 'AC-09').current_total, 390)
  assert.equal(bySku(g, 'WC-01').current_white, 50)
})
