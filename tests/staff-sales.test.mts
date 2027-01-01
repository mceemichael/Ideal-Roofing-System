import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import {
  SALES_EXPORT_COLUMNS,
  SALES_LISTS,
  canEditSales,
  canVoidSales,
  computeSaleFigures,
  csvCell,
  derivePaymentState,
  isoToBookDate,
  lookupSalesListPrice,
} from '../src/lib/staff/sales.ts'
import { SalesInputError, diffSale, normalizeSaleInput, type SalesRecordRow } from '../src/lib/staff/sales.ts'

test('sales book dropdown lists are copied exactly', () => {
  assert.deepEqual([...SALES_LISTS.AluProducts], ['Longspan', 'Steptiles', 'Metrocopo'])
  assert.deepEqual([...SALES_LISTS.AluSuppliers], ['Ezeugo', 'Ide Global'])
  assert.equal(SALES_LISTS.AluColours.length, 15)
  assert.deepEqual([...SALES_LISTS.StoneGrades], ['0.50mm', '0.55mm', '0.65mm'])
  assert.equal(SALES_LISTS.GutterItems.length, 23)
  assert.deepEqual([...SALES_LISTS.SourceList], ['From store', 'Bought in'])
  assert.deepEqual([...SALES_LISTS.StatusList], ['Unpaid', 'Part Paid', 'Paid', 'Delivered', 'Installed', 'Cancelled'])
  assert.deepEqual([...SALES_LISTS.SoldByList], ['Chinaza', 'Jennifer', 'Folake', 'Michael', 'Other'])
})

test('list price lookup matches the sales book VLOOKUP formulas', () => {
  assert.equal(lookupSalesListPrice('gutter', 'Gutter'), 4750)
  assert.equal(lookupSalesListPrice('gutter', 'Screw '), 6000)
  assert.equal(lookupSalesListPrice('stone', 'Milano', '0.55mm', 'Black'), 5200)
  // Colour-specific stone price beats the ANY price
  assert.equal(lookupSalesListPrice('stone', 'Bond', '0.55mm', 'Coffee Black'), 5300)
  assert.equal(lookupSalesListPrice('stone', 'Bond', '0.55mm', 'Black'), 5200)
  assert.equal(lookupSalesListPrice('stone', 'Shingle ', '0.55mm', 'Black'), 5200)
  assert.equal(lookupSalesListPrice('stone', 'Milano', '', 'Black'), null)
  assert.equal(lookupSalesListPrice('aluminium', 'Longspan', '0.45mm market grade'), 6000)
  assert.equal(lookupSalesListPrice('aluminium', 'Metrocopo', '0.55mm Cliper'), 13400)
  assert.equal(lookupSalesListPrice('aluminium', 'Longspan', 'unknown'), null)
})

test('computeSaleFigures follows Unit = List - Discount, Amount = Qty x Unit, Balance = Paid - Amount', () => {
  const f = computeSaleFigures({ listPrice: 6000, discount: 400, qty: 25, amountPaid: 140000 })
  assert.equal(f.unitPrice, 5600)
  assert.equal(f.amount, 140000)
  assert.equal(f.balance, 0)
  assert.equal(f.paymentState, 'Paid')

  const part = computeSaleFigures({ listPrice: 5200, discount: null, qty: 100, amountPaid: 200000 })
  assert.equal(part.amount, 520000)
  assert.equal(part.balance, -320000)
  assert.equal(part.paymentState, 'Part Paid')

  const unpaid = computeSaleFigures({ listPrice: 4750, discount: 0, qty: 10, amountPaid: null })
  assert.equal(unpaid.balance, -47500)
  assert.equal(unpaid.paymentState, 'Unpaid')

  const manual = computeSaleFigures({
    listPrice: 1250,
    discount: 0,
    qty: 20,
    amountPaid: 95000,
    unitPriceOverride: 95000,
    amountOverride: 95000,
  })
  assert.equal(manual.amount, 95000)
  assert.equal(manual.balance, 0)

  assert.equal(derivePaymentState(1000, 0), 'Unpaid')
  assert.equal(derivePaymentState(1000, 400), 'Part Paid')
  assert.equal(derivePaymentState(1000, 1000), 'Paid')
  assert.equal(derivePaymentState(1000, 1200), 'Paid')
})

test('normalizeSaleInput fills list price, computes figures and sets payment status on create', () => {
  const n = normalizeSaleInput(
    { category: 'aluminium', product_or_item: 'Longspan', grade: '0.45mm Market', qty: 10, discount: 400, supplier: 'Ide Global' },
    null,
    { today: '2026-12-23', soldBy: 'Folake' }
  )
  assert.equal(n.list_price, 6000)
  assert.equal(n.unit_price, 5600)
  assert.equal(n.amount, 56000)
  assert.equal(n.amount_paid, 0)
  assert.equal(n.balance, -56000)
  assert.equal(n.status, 'Unpaid')
  assert.equal(n.sale_date, '2026-12-23')
  assert.equal(n.sold_by, 'Folake')
  assert.equal(n.supplier, 'Ide Global')

  assert.throws(
    () => normalizeSaleInput({ category: 'stone', qty: 1 }, null, { today: '2026-12-23', soldBy: 'x' }),
    SalesInputError
  )
  assert.throws(
    () => normalizeSaleInput({ category: 'roof', product_or_item: 'x' }, null, { today: '2026-12-23', soldBy: 'x' }),
    SalesInputError
  )
})

const baseRow: SalesRecordRow = {
  id: 's1',
  category: 'stone',
  sale_date: '2026-12-01',
  pi_number: '3781188',
  invoice_id: null,
  customer_name: 'Moses',
  customer_phone: '0801',
  supplier: null,
  product_or_item: 'Milano',
  colour: 'Black',
  grade: '0.55mm',
  source: 'From store',
  qty: 100,
  list_price: 5200,
  discount: 0,
  unit_price: 5200,
  amount: 520000,
  amount_paid: 0,
  balance: -520000,
  paid_by: null,
  status: 'Delivered',
  sold_by: 'Folake',
  note: null,
  is_voided: 0,
  void_reason: null,
  voided_at: null,
  voided_by_username: null,
  import_source: null,
  import_notes: null,
  created_by_user_id: null,
  created_by_username: 'folake',
  updated_by_user_id: null,
  updated_by_username: 'folake',
  created_at: '2026-12-01 10:00:00',
  updated_at: '2026-12-01 10:00:00',
}

test('payment update recomputes balance and keeps a delivery status; diff records changes', () => {
  const n = normalizeSaleInput({ amount_paid: 520000, paid_by: 'Transfer' }, baseRow, {
    today: '2026-12-23',
    soldBy: 'Jennifer',
  })
  assert.equal(n.balance, 0)
  assert.equal(n.status, 'Delivered')
  assert.equal(n.amount, 520000)
  const changes = diffSale(baseRow, n)
  assert.deepEqual(changes.amount_paid, { from: 0, to: 520000 })
  assert.deepEqual(changes.balance, { from: -520000, to: 0 })
  assert.deepEqual(changes.paid_by, { from: null, to: 'Transfer' })
  assert.equal(changes.status, undefined)

  const partial = normalizeSaleInput({ amount_paid: 100000 }, { ...baseRow, status: 'Unpaid' }, {
    today: '2026-12-23',
    soldBy: 'Jennifer',
  })
  assert.equal(partial.status, 'Part Paid')
  assert.equal(partial.balance, -420000)
})

test('typed-over unit price / amount from the sales book survive an unrelated edit', () => {
  const typed: SalesRecordRow = { ...baseRow, category: 'gutter', product_or_item: 'Pipe', grade: null, qty: 24, list_price: 1250, unit_price: 1250, amount: 105600, amount_paid: 105600, balance: 0 }
  const n = normalizeSaleInput({ note: 'checked' }, typed, { today: '2026-12-23', soldBy: 'Jennifer' })
  assert.equal(n.amount, 105600)
  const requant = normalizeSaleInput({ qty: 10 }, typed, { today: '2026-12-23', soldBy: 'Jennifer' })
  assert.equal(requant.amount, 12500)
})

test('permissions: staff and admin can edit, only admin can void', () => {
  assert.equal(canEditSales('staff'), true)
  assert.equal(canEditSales('admin'), true)
  assert.equal(canVoidSales('staff'), false)
  assert.equal(canVoidSales('admin'), true)

  const voidRoute = readFileSync('src/app/api/staff/sales/[id]/void/route.ts', 'utf8')
  assert.match(voidRoute, /requireAdminAuth\(\)/)
  const listRoute = readFileSync('src/app/api/staff/sales/route.ts', 'utf8')
  assert.match(listRoute, /requireStaffAuth\(\)/)
  assert.match(listRoute, /auditStatement\(auth\.db, id, 'created'/)
  const patchRoute = readFileSync('src/app/api/staff/sales/[id]/route.ts', 'utf8')
  assert.match(patchRoute, /requireStaffAuth\(\)/)
  assert.match(patchRoute, /'updated'/)
})

test('CSV export uses the exact sales book headers and safe cells', () => {
  assert.deepEqual(
    SALES_EXPORT_COLUMNS.gutter.map((c) => c.header),
    ['Date', 'PI Number', 'Name', 'Column1', 'Item', 'Colour', 'Source', 'Qty', 'List Price', 'Discount', 'Unit Price', 'Amount', 'Amount Paid', 'Balance', 'Paid By', 'Status', 'Sold By', 'Note']
  )
  assert.deepEqual(
    SALES_EXPORT_COLUMNS.stone.map((c) => c.header),
    ['Date', 'Name', 'Phone', 'PI Number', 'Product', 'Colour', 'Grade', 'Source', 'Qty', 'List Price', 'Discount', 'Unit Price', 'Amount', 'Amount Paid', 'Balance', 'Paid By', 'Status', 'Sold By', 'Note']
  )
  assert.deepEqual(
    SALES_EXPORT_COLUMNS.aluminium.map((c) => c.header),
    ['Date', 'Name', 'Phone', 'PI Number', 'Supplier', 'Product', 'Colour', 'Grade', 'Qty', 'List Price', 'Discount', 'Unit Price', 'Amount', 'Amount Paid', 'Balance', 'Paid By', 'Status', 'Sold By', 'Note']
  )
  assert.equal(csvCell('Mr &Ajayi, "x"'), '"Mr &Ajayi, ""x"""')
  assert.equal(isoToBookDate('2026-12-21'), '21/12/2026')
})

test('sales schema and seed contain no cost, margin or stock data', () => {
  const stripComments = (src: string) =>
    src
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/--.*$/gm, '')
      .replace(/\/\/.*$/gm, '')

  // Schema: inspect column definitions of the sales tables only
  const schema = stripComments(readFileSync('migrations/0005_sales_records.sql', 'utf8'))
  const columns: string[] = []
  for (const m of schema.matchAll(/CREATE TABLE IF NOT EXISTS (\w+)\s*\(([\s\S]*?)\n\);/gi)) {
    for (const line of m[2].split('\n')) {
      const col = /^\s*(\w+)\s+(TEXT|REAL|INTEGER)\b/i.exec(line)
      if (col) columns.push(col[1].toLowerCase())
    }
  }
  assert.ok(columns.includes('list_price') && columns.includes('amount_paid'))
  assert.deepEqual(columns.filter((c) => /cost|profit|margin|stock|warehouse/.test(c)), [])

  // Seed: inspect the inserted column lists, not staff note text
  const seed = stripComments(readFileSync('migrations/0006_seed_existing_sales.sql', 'utf8'))
  const insertCols = [...seed.matchAll(/INSERT OR IGNORE INTO \w+ \(([^)]*)\)/g)].flatMap((m) =>
    m[1].split(',').map((c) => c.trim().toLowerCase())
  )
  assert.ok(insertCols.length > 0)
  assert.deepEqual([...new Set(insertCols)].filter((c) => /cost|profit|margin|stock|warehouse/.test(c)), [])

  // Code: identifiers in the sales library (comments stripped)
  const lib = stripComments(readFileSync('src/lib/staff/sales.ts', 'utf8')).toLowerCase()
  assert.doesNotMatch(lib, /cost_price|costprice|profit|margin|stock_qty|warehouse_qty/)

  assert.equal((seed.match(/INSERT OR IGNORE INTO sales_records/g) || []).length, 662)
})
