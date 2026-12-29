import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, readdirSync } from 'node:fs'
import {
  computeGutterInventory,
  computeStoneInventory,
  findUnmatchedSales,
  gutterStatus,
  normalizeSkuInput,
  normalizeStockInInput,
  stoneStatus,
  summarizeStock,
  StockInputError,
  type GutterInventoryRow,
  type GutterStockInRow,
  type StockSaleRow,
  type StoneInventoryRow,
  type StoneStockInRow,
} from '../src/lib/staff/stock.ts'

const stone = (o: Partial<StoneInventoryRow>): StoneInventoryRow => ({
  id: 'ST-01', sku: 'ST-01', product: 'Milano', colour: 'Black', grade: '0.55mm', unit: 'sqm',
  opening_qty: 100, reorder_level: 50, cost_price: 4000, selling_price: 5000, count_date: null, notes: null, ...o,
})
const gutter = (o: Partial<GutterInventoryRow>): GutterInventoryRow => ({
  id: 'WC-01', sku: 'WC-01', item: 'Gutter', tracks_colour: 1, unit: 'pc',
  opening_black: 10, opening_white: 20, reorder_level: 5, cost_price: 100, selling_price: 150, count_date: null, notes: null, ...o,
})
const sale = (o: Partial<StockSaleRow>): StockSaleRow => ({
  id: Math.random().toString(36).slice(2), category: 'stone', sale_date: '2026-10-01', product_or_item: 'Milano',
  colour: 'Black', grade: '0.55mm', source: 'From store', qty: 10, is_voided: 0, ...o,
})
const sIn = (o: Partial<StoneStockInRow>): StoneStockInRow => ({
  id: 'in', entry_date: '2026-10-01', supplier: null, product: 'Milano', colour: 'Black', grade: '0.55mm', qty: 20,
  unit_cost: 4000, line_total: 80000, notes: null, is_voided: 0, ...o,
})
const gIn = (o: Partial<GutterStockInRow>): GutterStockInRow => ({
  id: 'gin', entry_date: '2026-10-01', supplier: null, item: 'Gutter', colour: 'Black', qty: 5,
  unit_cost: 100, line_total: 500, notes: null, is_voided: 0, ...o,
})

test('stone: From store deducts; Bought in, blank source, aluminium and voided sales do not', () => {
  const [row] = computeStoneInventory(
    [stone({})],
    [sIn({ qty: 20 })],
    [
      sale({ qty: 10 }),
      sale({ qty: 30, source: 'Bought in' }),
      sale({ qty: 7, source: null }),
      sale({ qty: 5, source: 'Brought in' }),
      sale({ qty: 4, is_voided: 1 }),
      sale({ qty: 99, category: 'aluminium' }),
      sale({ qty: 3, product_or_item: ' milano ', colour: 'BLACK', grade: '0.55MM' }), // trimmed, case-insensitive
    ]
  )
  assert.equal(row.received, 20)
  assert.equal(row.sold, 13)
  assert.equal(row.current, 107)
  assert.equal(row.status, 'In stock')
  assert.equal(row.stock_cost, 107 * 4000)
  assert.equal(row.stock_at_selling, 107 * 5000)
})

test('stone: voided stock-in is ignored', () => {
  const [row] = computeStoneInventory([stone({})], [sIn({ qty: 20, is_voided: 1 }), sIn({ qty: 5 })], [])
  assert.equal(row.received, 5)
  assert.equal(row.current, 105)
})

test('stone count date: receipts on/after count date, From store sales strictly after', () => {
  const [row] = computeStoneInventory(
    [stone({ opening_qty: 15, count_date: '2026-10-29' })],
    [sIn({ entry_date: '2026-10-28', qty: 50 }), sIn({ entry_date: '2026-10-29', qty: 100 }), sIn({ entry_date: '2026-10-30', qty: 1 })],
    [sale({ sale_date: '2026-10-28', qty: 4 }), sale({ sale_date: '2026-10-29', qty: 7 }), sale({ sale_date: '2026-10-30', qty: 2 })]
  )
  assert.equal(row.received, 101)
  assert.equal(row.sold, 2)
  assert.equal(row.current, 114)
})

test('stone status rules and valuation', () => {
  assert.equal(stoneStatus(null, null, 10), 'Not counted')
  assert.equal(stoneStatus(5, 0, 10), 'Out of stock')
  assert.equal(stoneStatus(5, -3, 10), 'Out of stock')
  assert.equal(stoneStatus(5, 10, 10), 'Low stock')
  assert.equal(stoneStatus(5, 11, 10), 'In stock')
  const rows = computeStoneInventory(
    [stone({ id: 'a', opening_qty: null }), stone({ id: 'b', opening_qty: 0 }), stone({ id: 'c', opening_qty: 10, cost_price: null, selling_price: null })],
    [],
    []
  )
  assert.deepEqual(rows.map((r) => r.status), ['Not counted', 'Out of stock', 'Low stock'])
  assert.equal(rows[0].current, null)
  assert.equal(rows[0].stock_cost, null)
  assert.equal(rows[2].stock_cost, 0)
  assert.equal(rows[2].stock_at_selling, 0)
})

test('gutter: tracks colour keeps Black and White separate; accessories fold Black + N/A', () => {
  const rows = computeGutterInventory(
    [gutter({}), gutter({ id: 'AC-01', sku: 'AC-01', item: 'Wire', tracks_colour: 0, opening_black: 45, opening_white: 0 })],
    [gIn({ colour: 'Black', qty: 5 }), gIn({ colour: 'White', qty: 3 }), gIn({ item: 'Wire', colour: 'N/A', qty: 10 }), gIn({ item: 'Wire', colour: 'Black', qty: 2 })],
    [
      sale({ category: 'gutter', product_or_item: 'Gutter', colour: 'Black', grade: null, qty: 4 }),
      sale({ category: 'gutter', product_or_item: 'Gutter', colour: 'White', grade: null, qty: 6 }),
      sale({ category: 'gutter', product_or_item: 'Gutter', colour: 'N/A', grade: null, qty: 50 }), // colour-tracked: N/A not deducted
      sale({ category: 'gutter', product_or_item: 'Gutter', colour: 'Black', grade: null, qty: 9, source: 'Bought in' }),
      sale({ category: 'gutter', product_or_item: 'Wire', colour: 'N/A', grade: null, qty: 8 }),
      sale({ category: 'gutter', product_or_item: 'Wire', colour: 'Black', grade: null, qty: 1 }),
      sale({ category: 'gutter', product_or_item: 'Wire', colour: 'White', grade: null, qty: 2 }),
    ]
  )
  const g = rows[0]
  assert.equal(g.received_black, 5)
  assert.equal(g.received_white, 3)
  assert.equal(g.sold_black, 4)
  assert.equal(g.sold_white, 6)
  assert.equal(g.current_black, 11)
  assert.equal(g.current_white, 17)
  assert.equal(g.current_total, 28)
  const w = rows[1]
  assert.equal(w.received_black, 12)
  assert.equal(w.sold_black, 9)
  assert.equal(w.sold_white, 2)
  assert.equal(w.current_total, 46)
})

test('gutter count date: receipts and sales strictly after count date', () => {
  const [g] = computeGutterInventory(
    [gutter({ count_date: '2026-12-22' })],
    [gIn({ entry_date: '2026-12-22', qty: 40 }), gIn({ entry_date: '2026-12-23', qty: 2 })],
    [
      sale({ category: 'gutter', product_or_item: 'Gutter', colour: 'Black', grade: null, sale_date: '2026-12-22', qty: 3 }),
      sale({ category: 'gutter', product_or_item: 'Gutter', colour: 'Black', grade: null, sale_date: '2026-12-23', qty: 1 }),
      sale({ category: 'gutter', product_or_item: 'Gutter', colour: 'White', grade: null, sale_date: '2926-10-28', qty: 0 }),
    ]
  )
  assert.equal(g.received_black, 2)
  assert.equal(g.sold_black, 1)
  assert.equal(g.current_black, 11)
})

test('gutter status rules for items not tracked by colour', () => {
  assert.equal(gutterStatus(null, null, null, 5), 'Not counted')
  assert.equal(gutterStatus(0, 0, 0, 5), 'Out of stock')
  assert.equal(gutterStatus(3, 0, 3, 5), 'Low stock')
  assert.equal(gutterStatus(3, 3, 6, 5), 'In stock')
})

test('unmatched From store sales are flagged (unknown item, wrong grade, colour missing)', () => {
  const sales = [
    sale({ product_or_item: 'Gerard Ridges', colour: 'Black', grade: '0.50mm', qty: 5 }),
    sale({ product_or_item: 'Mystery Tile', qty: 5 }),
    sale({ product_or_item: 'Mystery Tile', qty: 5, source: 'Bought in' }),
    sale({ category: 'gutter', product_or_item: 'Outside', colour: 'N/A', grade: null }),
    sale({ category: 'gutter', product_or_item: 'Aluminium Gutter', colour: 'N/A', grade: null }),
    sale({ category: 'gutter', product_or_item: 'Wire', colour: 'N/A', grade: null }),
    sale({ qty: 1 }),
  ]
  const u = findUnmatchedSales(
    [stone({}), stone({ id: 'x', product: 'Gerard Ridges', colour: 'Black', grade: '0.55mm' })],
    [gutter({ id: 'o', item: 'Outside', tracks_colour: 1 }), gutter({ id: 'w', item: 'Wire', tracks_colour: 0 })],
    sales
  )
  assert.deepEqual(
    u.map((x) => x.product_or_item).sort(),
    ['Aluminium Gutter', 'Gerard Ridges', 'Mystery Tile', 'Outside']
  )
})

test('summary totals', () => {
  const st = computeStoneInventory([stone({ unit: 'sqm' }), stone({ id: 'f', product: 'Flatsheet', unit: 'pc', opening_qty: 10 })], [], [])
  const gu = computeGutterInventory([gutter({})], [], [])
  const s = summarizeStock(st, gu)
  assert.equal(s.stoneSqm, 100)
  assert.equal(s.flatsheetPcs, 10)
  assert.equal(s.gutterPcs, 30)
  assert.equal(s.totalStockCost, 100 * 4000 + 10 * 4000 + 30 * 100)
  assert.equal(s.totalStockAtSelling, 100 * 5000 + 10 * 5000 + 30 * 150)
})

test('stock-in input: line total = qty x unit cost; gutter colour normalized', () => {
  const v = normalizeStockInInput({ category: 'gutter', entry_date: '2026-12-23', item: 'Pipe', colour: 'white', qty: '3', unit_cost: '4100' })
  assert.equal(v.line_total, 12300)
  assert.equal(v.colour, 'White')
  assert.throws(() => normalizeStockInInput({ category: 'stone', entry_date: '23/12/2026', product: 'Bond', qty: 1 }), StockInputError)
  assert.throws(() => normalizeStockInInput({ category: 'aluminium', entry_date: '2026-12-23', product: 'x', qty: 1 }), StockInputError)
  const sku = normalizeSkuInput({ category: 'stone', sku: 'st-30', product: 'Bond', opening_qty: '' }, false)
  assert.equal(sku.sku, 'ST-30')
  assert.equal(sku.opening_qty, null)
})

test('every stock API route and the stock page require admin', () => {
  const routes = [
    'src/app/api/staff/stock/route.ts',
    'src/app/api/staff/stock/in/route.ts',
    'src/app/api/staff/stock/in/[id]/void/route.ts',
    'src/app/api/staff/stock/sku/route.ts',
    'src/app/api/staff/stock/sku/[category]/[id]/route.ts',
    'src/app/api/staff/stock/export/route.ts',
  ]
  for (const f of routes) {
    const src = readFileSync(f, 'utf8')
    assert.match(src, /requireAdminAuth\(\)/, f + ' must use requireAdminAuth')
    assert.doesNotMatch(src, /requireStaffAuth\(\)/, f + ' must not allow plain staff auth')
  }
  const page = readFileSync('src/app/(staff)/staff/stock/page.tsx', 'utf8')
  assert.match(page, /user\.role !== 'admin'/)
  assert.match(page, /redirect\('\/staff\/'\)/)
  const auth = readFileSync('src/lib/staff/auth.ts', 'utf8')
  assert.match(auth, /role !== 'admin'[\s\S]*403/)
})

test('stock tables are only referenced by admin stock code; staff endpoints never expose them', () => {
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(dir + '/' + d.name) : [dir + '/' + d.name]))
  const files = walk('src').filter((f) => /\.(ts|tsx)$/.test(f))
  const allowed = [
    'src/lib/staff/stock-db.ts',
    'src/app/api/staff/stock/',
  ]
  for (const f of files) {
    if (allowed.some((a) => f.startsWith(a))) continue
    const src = readFileSync(f, 'utf8')
    assert.doesNotMatch(src, /stone_inventory|gutter_inventory|stone_stock_in|gutter_stock_in|stock_ledger_sales|stock_audit_log/, f)
  }
  for (const f of ['src/components/staff/StaffPortalApp.tsx', 'src/components/staff/SalesApp.tsx']) {
    assert.match(readFileSync(f, 'utf8'), /(role === 'admin'|isAdmin) && \([\s\S]{0,400}\/staff\/stock\//, f + ' shows Stock link only for admin')
  }
})
