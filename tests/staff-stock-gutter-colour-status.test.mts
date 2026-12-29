import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { build } from 'esbuild'
import { computeGutterInventory, summarizeStock, type GutterInventoryRow, type StockStatus } from '../src/lib/staff/stock.ts'

const gutter = (o: Partial<GutterInventoryRow>): GutterInventoryRow => ({
  id: 'WC-05', sku: 'WC-05', item: 'Elbow', tracks_colour: 1, unit: 'pc',
  opening_black: 100, opening_white: 145, reorder_level: 40, cost_price: 100, selling_price: 150,
  count_date: null, notes: null, ...o,
})
const one = (o: Partial<GutterInventoryRow>) => computeGutterInventory([gutter(o)], [], [])[0]

const cases: Array<[string, Partial<GutterInventoryRow>, StockStatus, string]> = [
  ['Elbow WC-05: Black out, White available', { opening_black: 0, opening_white: 145 }, 'Out of stock', 'Out of stock (Black)'],
  ['White out, Black available', { opening_black: 50, opening_white: 0 }, 'Out of stock', 'Out of stock (White)'],
  ['both colours out', { opening_black: 0, opening_white: 0 }, 'Out of stock', 'Out of stock (Black & White)'],
  ['negative Black', { opening_black: -2, opening_white: 145 }, 'Out of stock', 'Out of stock (Black)'],
  ['blank Black opening counts as zero', { opening_black: null, opening_white: 145 }, 'Out of stock', 'Out of stock (Black)'],
  ['Black exactly at reorder level', { opening_black: 40, opening_white: 145 }, 'Low stock', 'Low stock (Black)'],
  ['White below reorder level', { opening_black: 145, opening_white: 39 }, 'Low stock', 'Low stock (White)'],
  ['both colours low', { opening_black: 3, opening_white: 40 }, 'Low stock', 'Low stock (Black & White)'],
  ['Black out and White low', { opening_black: 0, opening_white: 10 }, 'Out of stock', 'Out of stock (Black), Low (White)'],
  ['White out and Black low', { opening_black: 10, opening_white: 0 }, 'Out of stock', 'Out of stock (White), Low (Black)'],
  ['both colours above reorder level', { opening_black: 41, opening_white: 41 }, 'In stock', 'In stock'],
  ['no reorder level', { opening_black: 1, opening_white: 2, reorder_level: null }, 'In stock', 'In stock'],
  ['not counted', { opening_black: null, opening_white: null }, 'Not counted', 'Not counted'],
]

for (const [name, input, status, detail] of cases) {
  test('colour-tracked gutter status: ' + name, () => {
    const row = one(input)
    assert.equal(row.status, status)
    assert.equal(row.status_detail, detail)
  })
}

test('gutter accessories not tracked by colour use the total', () => {
  const ac = (black: number | null, white: number | null) =>
    one({ id: 'AC-11', sku: 'AC-11', item: 'Tornado Nail', tracks_colour: 0, opening_black: black, opening_white: white, reorder_level: 5 })
  for (const [row, expected] of [
    [ac(13, 0), 'In stock'],
    [ac(5, 0), 'Low stock'],
    [ac(0, 0), 'Out of stock'],
    [ac(null, null), 'Not counted'],
  ] as const) {
    assert.equal(row.status, expected)
    assert.equal(row.status_detail, expected)
  }
})

test('sales that exhaust one colour update gutter status and summary counts', () => {
  const rows = computeGutterInventory([gutter({ opening_black: 10 })], [], [{
    id: 's1', category: 'gutter', sale_date: '2026-12-28', product_or_item: 'Elbow', colour: 'Black',
    grade: null, qty: 10, source: 'From store', is_voided: 0,
  }])
  assert.equal(rows[0].current_black, 0)
  assert.equal(rows[0].current_total, 145)
  assert.equal(rows[0].status, 'Out of stock')
  const summary = summarizeStock([], rows)
  assert.equal(summary.outOfStock, 1)
  assert.equal(summary.inStock, 0)
})

test('Gutter table shows colour-specific badges in status filters and search', async () => {
  const bundled = await build({
    stdin: {
      contents: `
        import React from 'react'
        import { createRoot } from 'react-dom/client'
        import StockApp from './src/components/staff/StockApp'
        const root = createRoot(document.getElementById('root'))
        root.render(React.createElement(StockApp, { initialUser: { id:'u', username:'admin', displayName:'Admin', role:'admin', active:true, createdAt:'' } }))
        window.unmountStock = () => root.unmount()
      `,
      resolveDir: process.cwd(),
      loader: 'tsx',
    },
    bundle: true, write: false, platform: 'browser', format: 'iife', jsx: 'automatic', tsconfig: 'tsconfig.json',
    define: { 'process.env.NODE_ENV': '"production"', 'process.env': '{}' },
  })
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    url: 'https://example.test/staff/stock/', runScripts: 'outside-only',
  })
  const w = dom.window as any
  const gutterInventory = computeGutterInventory([
    gutter({ opening_black: 0 }),
    gutter({ id: 'WC-04', sku: 'WC-04', item: 'Clip', opening_black: 3, reorder_level: 50 }),
    gutter({ id: 'WC-01', sku: 'WC-01', item: 'Gutter', opening_black: 100 }),
  ], [], [])
  w.fetch = async () => ({
    ok: true, status: 200,
    json: async () => ({
      stoneInventory: [], gutterInventory, aluzincInventory: [], stoneIn: [], gutterIn: [], aluzincIn: [],
      unmatchedSales: [], summary: summarizeStock([], gutterInventory),
    }),
  })
  const pause = () => new Promise((r) => setTimeout(r, 20))
  const doc = w.document
  const statuses = () => Array.from(doc.querySelectorAll('tbody tr'))
    .map((r: any) => r.cells[13]?.textContent).filter(Boolean)
  async function filter(value: string) {
    const el = doc.querySelector('select') as HTMLSelectElement
    Object.getOwnPropertyDescriptor(w.HTMLSelectElement.prototype, 'value')!.set!.call(el, value)
    el.dispatchEvent(new w.Event('change', { bubbles: true }))
    await pause()
  }
  async function search(value: string) {
    const el = doc.querySelector('input[placeholder="Search SKU, product, colour…"]') as HTMLInputElement
    Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, 'value')!.set!.call(el, value)
    el.dispatchEvent(new w.Event('input', { bubbles: true }))
    await pause()
  }
  try {
    w.eval(bundled.outputFiles[0].text)
    await pause()
    await pause()
    const button = Array.from(doc.querySelectorAll('button')).find((b: any) => b.textContent === 'Gutter Inventory') as HTMLButtonElement
    button.click()
    await pause()
    assert.deepEqual(statuses(), ['Out of stock (Black)', 'Low stock (Black)', 'In stock'])
    await filter('Out of stock')
    assert.deepEqual(statuses(), ['Out of stock (Black)'])
    assert.ok(doc.querySelector('td span.bg-red-100'))
    await filter('Low stock')
    assert.deepEqual(statuses(), ['Low stock (Black)'])
    assert.ok(doc.querySelector('td span.bg-amber-100'))
    await filter('All')
    await search('out of stock')
    assert.deepEqual(statuses(), ['Out of stock (Black)'])
    await search('low stock (black)')
    assert.deepEqual(statuses(), ['Low stock (Black)'])
    await filter('Out of stock')
    assert.deepEqual(statuses(), [])
  } finally {
    w.unmountStock?.()
    dom.window.close()
  }
  const csv = readFileSync('src/app/api/staff/stock/export/route.ts', 'utf8')
  assert.match(csv, /\['Status', 'status_detail'\]/)
})
