import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import ts from 'typescript'
import * as stock from '../src/lib/staff/stock.ts'
import {
  accessoryItemName,
  computeAluzincInventory,
  computeGutterInventory,
  computeStoneInventory,
  findUnmatchedSales,
  type GutterInventoryRow,
  type GutterStockInRow,
  type StockSaleRow,
  type StoneInventoryRow,
  type StoneStockInRow,
} from '../src/lib/staff/stock.ts'
import { normalizeSaleInput } from '../src/lib/staff/sales.ts'

const stone = (sku: string, colour: string, grade = '0.55mm'): StoneInventoryRow => ({
  id: sku, sku, product: 'Gerard Ridges', colour, grade, unit: 'pc',
  opening_qty: 168, reorder_level: 5, cost_price: 100, selling_price: 200,
  count_date: '2026-12-23', notes: null,
})
const gutter = (sku: string, item: string, tracks_colour: number): GutterInventoryRow => ({
  id: sku, sku, item, tracks_colour, unit: 'pc', opening_black: 50, opening_white: 50,
  reorder_level: 5, cost_price: 100, selling_price: 200, count_date: '2026-12-22', notes: null,
})
const stoneInv = [
  stone('ST-23', 'Black'),
  stone('ST-26', 'Wine with Black Patch'),
  stone('ST-OTHER', 'Black', '0.50mm'),
]
const gutterInv = [
  gutter('WC-07', 'Outside', 1),
  gutter('WC-08', 'Inside', 1),
  gutter('AC-11', 'Tornado Nail', 0),
  gutter('AC-09', 'Gerard Nail', 0),
]
const aluzincInv = [{ ...stone('AZ-01', 'Black', '0.20mm'), product: 'Alu Zinc' }]
const own = { stone: stoneInv, aluzinc: aluzincInv }
const sale = (o: Partial<StockSaleRow>): StockSaleRow => ({
  id: 'sale', category: 'stone', sale_date: '2026-12-28', product_or_item: 'Ridge Cap',
  colour: 'Black', grade: '0.55mm', source: 'From store', supplied: 'Yes',
  qty: 2, is_voided: 0, origin: 'portal', ...o,
})
const variants = (name: string) => [
  name,
  name.toUpperCase(),
  name.toLowerCase(),
  '  ' + name.replace(/ /g, '   ') + '\t ',
  name.replace(/ /g, '\u00a0'),
]
const stoneAliases = ['Ridge Cap', 'Ridge Caps', 'Gerard Ridges']
const outerAliases = ['Outer Corners', 'Outer Corner', 'Outside Corner', 'Outside Corners', 'Outside']
const innerAliases = ['Inner Corners', 'Inner Corner', 'Inside Corner', 'Inside Corners', 'Inside']
const nailAliases = ['Tonado Nail', 'Tonado Nails', 'Tornado Nails', 'Tornado Nail']
const groups = [
  { aliases: outerAliases, sku: 'WC-07', canonical: 'outside' },
  { aliases: innerAliases, sku: 'WC-08', canonical: 'inside' },
  { aliases: nailAliases, sku: 'AC-11', canonical: 'tornado nail' },
]

for (const alias of stoneAliases) {
  test(`stone alias "${alias}" deducts only the matching colour and grade`, () => {
    for (const name of variants(alias)) {
      const black = sale({ product_or_item: name, qty: 18 })
      const wine = sale({ id: 'wine', product_or_item: name, colour: 'Wine with Black Patch', qty: 3 })
      const result = computeStoneInventory(stoneInv, [], [black, wine])
      assert.deepEqual(result.map((r) => [r.sku, r.sold, r.current]), [
        ['ST-23', 18, 150], ['ST-26', 3, 165], ['ST-OTHER', 0, 168],
      ], name)
      assert.equal(result[0].product, 'Gerard Ridges')
      assert.equal(black.product_or_item, name)
      assert.deepEqual(findUnmatchedSales(stoneInv, gutterInv, [black, wine], aluzincInv), [])
      assert.deepEqual(
        computeGutterInventory(gutterInv, [], [black, wine], own).map((r) => r.sold_black + r.sold_white),
        [0, 0, 0, 0]
      )
    }
  })
}

for (const group of groups) {
  for (const alias of group.aliases) {
    test(`gutter alias "${alias}" deducts only ${group.sku}`, () => {
      for (const name of variants(alias)) {
        assert.equal(accessoryItemName(name), group.canonical, name)
        const rows = [
          sale({ category: 'gutter', product_or_item: name, colour: 'Black', grade: null, qty: 6 }),
          sale({ id: 'white', category: 'gutter', product_or_item: name, colour: 'White', grade: null, qty: 2 }),
        ]
        const result = computeGutterInventory(gutterInv, [], rows, own)
        for (const r of result) {
          assert.deepEqual(
            [r.sold_black, r.sold_white],
            r.sku === group.sku ? [6, 2] : [0, 0],
            name + ' / ' + r.sku
          )
        }
        assert.deepEqual(result.map((r) => r.item), gutterInv.map((r) => r.item))
        assert.deepEqual(findUnmatchedSales(stoneInv, gutterInv, rows, aluzincInv), [])

        const onStone = rows.map((r) => ({ ...r, category: 'stone' }))
        const stoneResult = computeGutterInventory(gutterInv, [], onStone, own)
        assert.equal(stoneResult.find((r) => r.sku === group.sku)!.current_total, 92, name)
        assert.deepEqual(findUnmatchedSales(stoneInv, gutterInv, onStone, aluzincInv), [])
      }
    })
  }
}

test('Tornado Nail aliases on Stone, Aluminium and Alu Zinc sales deduct from AC-11 once', () => {
  for (const category of ['stone', 'aluminium', 'aluzinc']) {
    for (const alias of nailAliases) {
      for (const name of variants(alias)) {
        const row = sale({ category, product_or_item: name, colour: 'N/A', grade: null, qty: 2 })
        const result = computeGutterInventory(gutterInv, [], [row], own)
        assert.deepEqual(result.map((r) => [r.sku, r.current_total]), [
          ['WC-07', 100], ['WC-08', 100], ['AC-11', 98], ['AC-09', 100],
        ], category + ': ' + name)
        assert.deepEqual(findUnmatchedSales(stoneInv, gutterInv, [row], aluzincInv), [])
      }
    }
  }
})

test('colour-independent Tornado Nail deducts when a cross-category sale carries the roof colour', () => {
  for (const [category, colour] of [['stone', 'Wine with Black Patch'], ['aluminium', 'T/Black'], ['aluzinc', 'Nut Brown']]) {
    for (const name of nailAliases) {
      const row = sale({ category, colour, product_or_item: name })
      const nails = computeGutterInventory(gutterInv, [], [row], own).find((r) => r.sku === 'AC-11')!
      assert.equal(nails.current_total, 98)
    }
  }
})

test('Aluminium and Alu Zinc sales do not deduct non-accessory aliases or unrelated stock', () => {
  for (const category of ['aluminium', 'aluzinc']) {
    const rows = [...stoneAliases, ...outerAliases, ...innerAliases, 'Longspan', 'Normal Longspan']
      .map((name, i) => sale({ id: String(i), category, product_or_item: name }))
    assert.deepEqual(computeGutterInventory(gutterInv, [], rows, own).map((r) => r.current_total), [100, 100, 100, 100])
    assert.deepEqual(computeStoneInventory(stoneInv, [], rows).map((r) => r.sold), [0, 0, 0])
  }
  const az = sale({ category: 'aluzinc', product_or_item: 'Alu Zinc', grade: '0.20mm' })
  assert.equal(computeAluzincInventory(aluzincInv, [], [az])[0].sold, 2)
  assert.equal(computeAluzincInventory(aluzincInv, [], [az])[0].product, 'Alu Zinc')
})

test('aliases preserve unmatched warnings for wrong colours, grades and unknown items', () => {
  const wrongGrade = sale({ product_or_item: 'Ridge Caps', grade: '0.70mm' })
  const wrongColour = sale({ category: 'gutter', product_or_item: 'Outer Corners', colour: 'N/A' })
  const unknown = sale({ category: 'gutter', product_or_item: 'Unknown Corner' })
  assert.deepEqual(
    findUnmatchedSales(stoneInv, gutterInv, [wrongGrade, wrongColour, unknown]).map((r) => r.reason),
    [
      'Product exists but Colour/Grade does not match any Stone SKU',
      'Colour is not Black or White, so it was not deducted from WC-07',
      'Item does not match any Gutter SKU',
    ]
  )
  assert.equal(computeStoneInventory(stoneInv, [], [wrongGrade]).reduce((n, r) => n + r.sold, 0), 0)
  assert.deepEqual(
    findUnmatchedSales(stoneInv, gutterInv, [{ ...wrongGrade, sale_date: '2026-12-23' }]),
    []
  )
})

test('aliases respect supplied status, source, voiding and count dates', () => {
  const ignored: Partial<StockSaleRow>[] = [
    { source: 'Bought in' },
    { source: null },
    { source: '' },
    { supplied: 'No' },
    { is_voided: 1 },
    { sale_date: '2026-12-22' },
  ]
  const items: Partial<StockSaleRow>[] = [
    { category: 'stone', product_or_item: 'Ridge Cap' },
    { category: 'gutter', product_or_item: 'Outer Corners' },
    { category: 'gutter', product_or_item: 'Inner Corners' },
    { category: 'gutter', product_or_item: 'Tonado Nail' },
    { category: 'stone', product_or_item: 'Tonado Nail' },
    { category: 'aluminium', product_or_item: 'Tonado Nail' },
  ]
  const rows = items.flatMap((item) => ignored.map((i) => sale({ ...item, ...i })))
  assert.deepEqual(computeStoneInventory(stoneInv, [], rows).map((r) => r.sold), [0, 0, 0])
  assert.deepEqual(computeGutterInventory(gutterInv, [], rows, own).map((r) => r.current_total), [100, 100, 100, 100])
  assert.deepEqual(findUnmatchedSales(stoneInv, gutterInv, rows, aluzincInv), [])
})

test('stock receipts entered under aliases add to the canonical SKU', () => {
  const stoneIn: StoneStockInRow = {
    id: 'in1', entry_date: '2026-12-28', supplier: null, product: 'Ridge Caps',
    colour: 'Black', grade: '0.55mm', qty: 4, unit_cost: null, line_total: null, notes: null, is_voided: 0,
  }
  assert.equal(computeStoneInventory(stoneInv, [stoneIn], []).find((r) => r.sku === 'ST-23')!.received, 4)
  for (const group of groups) {
    for (const alias of group.aliases) {
      const input: GutterStockInRow = {
        id: 'in2', entry_date: '2026-12-28', supplier: null, item: alias,
        colour: 'Black', qty: 4, unit_cost: null, line_total: null, notes: null, is_voided: 0,
      }
      const result = computeGutterInventory(gutterInv, [input], [], own)
      for (const r of result) assert.equal(r.received_black, r.sku === group.sku ? 4 : 0)
    }
  }
})

test('a stone product alias is never deducted twice across categories', () => {
  const clash = [...gutterInv, gutter('AC-99', 'Gerard Ridges', 0)]
  const rows = [sale({ product_or_item: 'Ridge Cap' })]
  const result = computeGutterInventory(clash, [], rows, own)
  assert.equal(result.find((r) => r.sku === 'AC-99')!.sold_black, 0)
  assert.equal(computeStoneInventory(stoneInv, [], rows)[0].sold, 2)
})

test('recording a sale preserves the alternate name entered by staff', () => {
  const n = normalizeSaleInput(
    { category: 'gutter', product_or_item: 'Tonado Nail', colour: 'N/A', source: 'From store', supplied: 'Yes', qty: 2, list_price: 2000 },
    null,
    { today: '2026-12-29', soldBy: 'Michael' }
  )
  assert.equal(n.product_or_item, 'Tonado Nail')
})

test('stock book database loader includes Aluminium accessories but not duplicates or excluded sales', async () => {
  const sqlite = new DatabaseSync(':memory:')
  try {
    for (const table of ['stone_inventory', 'gutter_inventory', 'aluzinc_inventory', 'stone_stock_in', 'gutter_stock_in', 'aluzinc_stock_in', 'stock_ledger_sales']) {
      sqlite.exec(`CREATE TABLE ${table} (id TEXT, is_voided INTEGER DEFAULT 0, entry_date TEXT, created_at TEXT)`)
    }
    sqlite.exec(`CREATE TABLE sales_records (
      id TEXT, category TEXT, sale_date TEXT, pi_number TEXT, customer_name TEXT, product_or_item TEXT,
      colour TEXT, grade TEXT, source TEXT, supplied TEXT, qty REAL, is_voided INTEGER DEFAULT 0, import_source TEXT
    )`)
    const insert = sqlite.prepare(
      `INSERT INTO sales_records (id, category, sale_date, product_or_item, colour, source, supplied, qty, is_voided, import_source)
       VALUES (?, ?, '2026-12-28', ?, 'T/Black', 'From store', ?, 2, ?, ?)`
    )
    insert.run('a1', 'aluminium', 'Tonado Nail', 'Yes', 0, null)
    insert.run('a2', 'aluminium', 'Longspan', 'Yes', 0, null)
    insert.run('a3', 'aluminium', 'Tonado Nail', 'No', 0, null)
    insert.run('a4', 'aluminium', 'Tonado Nail', 'Yes', 1, null)
    insert.run('a5', 'aluminium', 'Tonado Nail', 'Yes', 0, 'sales_book')

    const data = sqlite
    const adapter = {
      prepare(sql: string) {
        return {
          async all() {
            if (sql.includes('FROM stock_ledger_sales')) return { results: [] }
            if (sql.includes('FROM gutter_inventory')) return { results: gutterInv }
            if (sql.includes('FROM stone_inventory')) return { results: stoneInv }
            return { results: data.prepare(sql).all() }
          },
        }
      },
    }
    const source = readFileSync('src/lib/staff/stock-db.ts', 'utf8')
    const js = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText
    const loaded = { exports: {} as { loadStockBook: (db: unknown) => Promise<{ gutterInventory: stock.GutterStockLine[]; unmatchedSales: stock.UnmatchedSale[] }> } }
    new Function('require', 'module', 'exports', js)(
      (id: string) => {
        assert.equal(id, './stock')
        return stock
      },
      loaded,
      loaded.exports
    )
    const result = await loaded.exports.loadStockBook(adapter)
    assert.equal(result.gutterInventory.find((r) => r.sku === 'AC-11')!.current_total, 98)
    assert.deepEqual(result.unmatchedSales, [])
  } finally {
    sqlite.close()
  }
})
