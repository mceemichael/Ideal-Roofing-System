import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, readdirSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import {
  computeAluzincInventory,
  findUnmatchedSales,
  normalizeSkuInput,
  normalizeStockInInput,
  summarizeStock,
  type AluzincInventoryRow,
  type AluzincStockInRow,
  type StockSaleRow,
} from '../src/lib/staff/stock.ts'
import {
  SALES_CATEGORIES,
  SALES_CATEGORY_LABELS,
  SALES_EXPORT_COLUMNS,
  isSalesCategory,
  lookupSalesListPrice,
  normalizeSaleInput,
} from '../src/lib/staff/sales.ts'
import { VALID_CATEGORY_KEYS } from '../src/lib/staff/constants.ts'

function migratedDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:')
  db.exec('PRAGMA foreign_keys = ON')
  const files = readdirSync('migrations').filter((f) => f.endsWith('.sql')).sort()
  assert.ok(files.includes('0010_alu_zinc.sql'))
  for (const f of files) db.exec(readFileSync('migrations/' + f, 'utf8'))
  return db
}

const rows = <T,>(db: DatabaseSync, sql: string): T[] => db.prepare(sql).all() as T[]

test('migration 0010: Alu Zinc stock book seeded with 31 bundles = ₦1,333,000 cost / ₦1,643,000 selling', () => {
  const db = migratedDb()
  const inv = rows<AluzincInventoryRow>(db, 'SELECT * FROM aluzinc_inventory ORDER BY sku')
  const inn = rows<AluzincStockInRow>(db, 'SELECT * FROM aluzinc_stock_in ORDER BY id')
  assert.deepEqual(inv.map((r) => [r.sku, r.product, r.colour, r.grade, r.unit, r.cost_price, r.selling_price]), [
    ['AZ-01', 'Alu Zinc', 'Black', '0.20mm', 'bundle', 43000, 53000],
    ['AZ-02', 'Alu Zinc', 'Nut Brown', '0.20mm', 'bundle', 43000, 53000],
    ['AZ-03', 'Alu Zinc', 'Beige', '0.20mm', 'bundle', 43000, 53000],
  ])
  assert.deepEqual(inn.map((r) => [r.entry_date, r.colour, Number(r.qty)]), [
    ['2026-12-23', 'Beige', 11],
    ['2026-12-23', 'Black', 10],
    ['2026-12-23', 'Nut Brown', 10],
  ])
  const sales = rows<StockSaleRow>(db, 'SELECT * FROM sales_records')
  const lines = computeAluzincInventory(inv, inn, sales)
  assert.deepEqual(lines.map((l) => [l.sku, l.current]), [['AZ-01', 10], ['AZ-02', 10], ['AZ-03', 11]])
  const s = summarizeStock([], [], lines)
  assert.equal(s.aluzincBundles, 31)
  assert.equal(s.aluzincStockCost, 1333000)
  assert.equal(s.aluzincStockAtSelling, 1643000)
  assert.equal(s.totalStockCost, 1333000)

  // Existing data preserved
  assert.equal(rows<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM sales_records')[0].n, 662)
  assert.equal(rows<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM sales_audit_log')[0].n >= 662, true)
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
  const auditSql = rows<{ sql: string }>(db, "SELECT sql FROM sqlite_master WHERE name = 'stock_audit_log'")[0].sql
  for (const t of ['stone_sku', 'gutter_sku', 'stone_in', 'gutter_in', 'ledger_sale', 'aluzinc_sku', 'aluzinc_in']) assert.ok(auditSql.includes(`'${t}'`), t)
  assert.equal(rows<{ n: number }>(db, "SELECT COUNT(*) AS n FROM stock_audit_log WHERE entity_type LIKE 'aluzinc%'")[0].n, 6)
})

test('migration 0010: Proforma category Alu Zinc starts at 48001 with 3 items at ₦53,000/bundle, no cost or stock data', () => {
  const db = migratedDb()
  const cat = rows<{ key: string; label: string; next_number: number; default_gauge: string }>(db, "SELECT * FROM categories WHERE key = 'alu-zinc'")[0]
  assert.equal(cat.label, 'Alu Zinc')
  assert.equal(cat.next_number, 48001)
  assert.equal(cat.default_gauge, '0.20mm')
  const items = rows<{ name: string; unit: string; unit_price: number }>(db, "SELECT * FROM price_items WHERE category_key = 'alu-zinc' ORDER BY sort_order")
  assert.deepEqual(items.map((i) => [i.name, i.unit, i.unit_price]), [
    ['Alu Zinc 0.20mm - Black', 'bundle', 53000],
    ['Alu Zinc 0.20mm - Nut Brown', 'bundle', 53000],
    ['Alu Zinc 0.20mm - Beige', 'bundle', 53000],
  ])
  const cols = rows<{ name: string }>(db, 'PRAGMA table_info(price_items)').map((c) => c.name)
  assert.deepEqual(cols.filter((c) => /cost|stock|margin/.test(c)), [])
  assert.equal(rows<{ n: number }>(db, "SELECT COUNT(*) AS n FROM invoices WHERE invoice_number = 48001")[0].n, 0)

  assert.ok((VALID_CATEGORY_KEYS as readonly string[]).includes('alu-zinc'))
  assert.match(readFileSync('src/app/api/staff/categories/route.ts', 'utf8'), /WHEN "alu-zinc" THEN 5/)

  // Proforma / price / sales code never reads the Alu Zinc stock tables
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(dir + '/' + d.name) : [dir + '/' + d.name]))
  for (const f of walk('src').filter((f) => /\.(ts|tsx)$/.test(f))) {
    if (f.startsWith('src/lib/staff/stock-db.ts') || f.startsWith('src/app/api/staff/stock/')) continue
    assert.doesNotMatch(readFileSync(f, 'utf8'), /aluzinc_inventory|aluzinc_stock_in/, f)
  }
})

test('Alu Zinc stock is Admin-only: 403 for staff API calls, redirect for the stock page', () => {
  for (const f of [
    'src/app/api/staff/stock/route.ts',
    'src/app/api/staff/stock/in/route.ts',
    'src/app/api/staff/stock/in/[id]/void/route.ts',
    'src/app/api/staff/stock/sku/route.ts',
    'src/app/api/staff/stock/sku/[category]/[id]/route.ts',
    'src/app/api/staff/stock/export/route.ts',
  ]) {
    const src = readFileSync(f, 'utf8')
    assert.match(src, /requireAdminAuth\(\)/, f)
    assert.doesNotMatch(src, /requireStaffAuth\(\)/, f)
  }
  const auth = readFileSync('src/lib/staff/auth.ts', 'utf8')
  assert.match(auth, /role !== 'admin'[\s\S]*403/)
  const page = readFileSync('src/app/(staff)/staff/stock/page.tsx', 'utf8')
  assert.match(page, /user\.role !== 'admin'[\s\S]*redirect\('\/staff\/'\)/)
  assert.match(page, /if \(!user\) \{[\s\S]*redirect\('\/staff\/login\/'\)/)
  // Stock-In / SKU / export accept the aluzinc category
  assert.equal(normalizeStockInInput({ category: 'aluzinc', entry_date: '2026-12-24', product: 'Alu Zinc', colour: 'Black', grade: '0.20mm', qty: '2', unit_cost: '43000' }).line_total, 86000)
  assert.equal(normalizeSkuInput({ category: 'aluzinc', sku: 'az-04', product: 'Alu Zinc', colour: 'Grey', grade: '0.20mm' }, false).grade, '0.20mm')
  const ui = readFileSync('src/components/staff/StockApp.tsx', 'utf8')
  assert.match(ui, /'Alu Zinc Inventory'/)
})

test('Alu Zinc Sales: category, ₦53,000/bundle list price and export columns', () => {
  assert.ok(isSalesCategory('aluzinc'))
  assert.ok(SALES_CATEGORIES.includes('aluzinc'))
  assert.equal(SALES_CATEGORY_LABELS.aluzinc, 'Alu Zinc Sales')
  assert.equal(lookupSalesListPrice('aluzinc', 'Alu Zinc', '0.20mm', 'Beige'), 53000)
  assert.equal(lookupSalesListPrice('aluzinc', 'alu zinc', '', 'Black'), 53000)
  assert.equal(lookupSalesListPrice('aluzinc', 'Alu Zinc 0.20mm - Black', '0.20mm', 'Black'), null)
  assert.ok(SALES_EXPORT_COLUMNS.aluzinc.some((c) => c.header === 'Gauge'))
  assert.ok(SALES_EXPORT_COLUMNS.aluzinc.some((c) => c.header === 'Source'))
  const n = normalizeSaleInput(
    { category: 'aluzinc', product_or_item: 'Alu Zinc', colour: 'Nut Brown', grade: '0.20mm', source: 'From store', qty: 2 },
    null,
    { today: '2026-12-23', soldBy: 'Michael' }
  )
  assert.equal(n.category, 'aluzinc')
  assert.equal(n.list_price, 53000)
  assert.equal(n.amount, 106000)
  assert.equal(n.source, 'From store')
})

test('1-click Record Sale from an Alu Zinc proforma pre-fills Product Alu Zinc, Colour and Gauge 0.20mm, Source From store', () => {
  const ui = readFileSync('src/components/staff/SalesApp.tsx', 'utf8')
  assert.match(ui, /if \(key === 'alu-zinc'\) return 'aluzinc'/)
  assert.match(ui, /product: ALU_ZINC_PRODUCT,\s*grade: ALU_ZINC_GAUGE,\s*colour,\s*source: 'From store',/)
  assert.match(ui, /export const ALU_ZINC_PRODUCT = 'Alu Zinc'/)
  assert.match(ui, /export const ALU_ZINC_GAUGE = '0.20mm'/)
  assert.match(ui, /'Alu Zinc Sales'/)
})

test('From store Alu Zinc sales deduct live from the matching SKU; other sources / voided do not', () => {
  const db = migratedDb()
  const inv = rows<AluzincInventoryRow>(db, 'SELECT * FROM aluzinc_inventory ORDER BY sku')
  const inn = rows<AluzincStockInRow>(db, 'SELECT * FROM aluzinc_stock_in')
  const ins = db.prepare(
    `INSERT INTO sales_records (id, category, sale_date, product_or_item, colour, grade, source, qty, is_voided)
     VALUES (?, 'aluzinc', ?, ?, ?, ?, ?, ?, ?)`
  )
  ins.run('az-sale-1', '2026-12-24', 'Alu Zinc', 'Black', '0.20mm', 'From store', 3, 0)
  ins.run('az-sale-2', '2026-12-24', 'Alu Zinc', 'Beige', '0.20mm', 'From store', 1, 0)
  ins.run('az-sale-3', '2026-12-24', 'Alu Zinc', 'Nut Brown', '0.20mm', 'Bought in', 5, 0)
  ins.run('az-sale-4', '2026-12-24', 'Alu Zinc', 'Nut Brown', '0.20mm', 'From store', 4, 1)
  ins.run('az-sale-5', '2026-12-24', 'Alu Zinc 0.20mm - Nut Brown', 'Nut Brown', '0.20mm', 'From store', 2, 0)

  const sales = rows<StockSaleRow>(db, "SELECT *, 'portal' AS origin FROM sales_records WHERE is_voided = 0 AND import_source IS NULL AND category IN ('stone', 'gutter', 'aluzinc')")
  const lines = computeAluzincInventory(inv, inn, sales)
  assert.deepEqual(lines.map((l) => [l.sku, l.sold, l.current]), [['AZ-01', 3, 7], ['AZ-02', 0, 10], ['AZ-03', 1, 10]])
  const s = summarizeStock([], [], lines)
  assert.equal(s.aluzincBundles, 27)

  const unmatched = findUnmatchedSales([], [], sales, inv)
  assert.deepEqual(unmatched.map((u) => u.id), ['az-sale-5'])

  // Voiding the Black sale restores stock
  db.prepare("UPDATE sales_records SET is_voided = 1 WHERE id = 'az-sale-1'").run()
  const sales2 = rows<StockSaleRow>(db, "SELECT * FROM sales_records WHERE is_voided = 0 AND import_source IS NULL AND category IN ('stone', 'gutter', 'aluzinc')")
  assert.equal(computeAluzincInventory(inv, inn, sales2)[0].current, 10)
})
