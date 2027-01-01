import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { build } from 'esbuild'
import postcss from 'postcss'

test('Stock Book tables start with the pinned product or item and preserve SKUs and remaining data', async () => {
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
    bundle: true,
    write: false,
    platform: 'browser',
    format: 'iife',
    jsx: 'automatic',
    tsconfig: 'tsconfig.json',
    define: { 'process.env.NODE_ENV': '"production"', 'process.env': '{}' },
  })
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    url: 'https://example.test/staff/stock/',
    runScripts: 'outside-only',
  })
  const w = dom.window as any
  const base = {
    id: '1', sku: 'ST-23', product: 'Gerard Ridges', item: 'Outside',
    colour: 'Black', grade: '0.55mm', unit: 'pc', tracks_colour: 1,
    opening_qty: 168, received: 0, sold: 18, current: 150, current_total: 37,
    status: 'In stock', entry_date: '2026-12-28', supplier: 'Test supplier', qty: 5, is_voided: 0,
  }
  w.fetch = async () => ({
    ok: true, status: 200,
    json: async () => ({
      stoneInventory: [base], gutterInventory: [base], aluzincInventory: [{ ...base, sku: 'AZ-01', product: 'Alu Zinc' }],
      stoneIn: [base], gutterIn: [{ ...base, is_voided: 1 }], aluzincIn: [base], unmatchedSales: [],
    }),
  })
  const pause = () => new Promise((r) => setTimeout(r, 20))
  const doc = w.document
  async function open(label: string) {
    const button = Array.from(doc.querySelectorAll('button')).find((b: any) => b.textContent === label) as any
    assert.ok(button, label)
    button.click()
    await pause()
  }
  try {
    w.eval(bundled.outputFiles[0].text)
    await pause()
    for (const [label, heading, name, sku, second, count] of [
      ['Stone Inventory', 'Product', 'Gerard Ridges', 'ST-23', 'Colour', 16],
      ['Gutter Inventory', 'Item', 'Outside', 'ST-23', 'Tracks Colour', 20],
      ['Alu Zinc Inventory', 'Product', 'Alu Zinc', 'AZ-01', 'Colour', 16],
      ['Stock-In Log', 'Product', 'Gerard Ridges', null, 'Date', 11],
    ] as const) {
      await open(label)
      const table = doc.querySelector('table') as HTMLTableElement
      assert.ok(table, label)
      assert.ok(table.classList.contains('stock-inventory-table'))
      assert.ok(table.parentElement!.classList.contains('stock-inventory-scroll'))
      const headers = Array.from(table.querySelectorAll('thead th'))
      const row = table.querySelector('tbody tr') as HTMLTableRowElement
      assert.equal(headers.length, count, label)
      assert.equal(row.cells.length, count, label)
      assert.equal(headers[0].textContent, heading)
      assert.equal(headers[1].textContent, second)
      assert.ok(headers[0].classList.contains('stock-product-cell'))
      assert.ok(row.cells[0].classList.contains('stock-product-cell'))
      assert.ok(row.cells[0].textContent!.includes(name))
      if (sku) assert.ok(row.cells[0].textContent!.includes('SKU: ' + sku))
      assert.equal(table.querySelectorAll('.stock-product-cell').length, 2)
      if (sku) {
        const search = doc.querySelector('input[placeholder="Search SKU, product, colour…"]') as HTMLInputElement
        Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, 'value')!.set!.call(search, 'no-such-product')
        search.dispatchEvent(new w.Event('input', { bubbles: true }))
        await pause()
        assert.equal((doc.querySelector('tbody td[colspan]') as HTMLTableCellElement).colSpan, count)
        Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, 'value')!.set!.call(search, '')
        search.dispatchEvent(new w.Event('input', { bubbles: true }))
        await pause()
      } else {
        const select = doc.querySelector('select') as HTMLSelectElement
        for (const category of ['gutter', 'aluzinc']) {
          Object.getOwnPropertyDescriptor(w.HTMLSelectElement.prototype, 'value')!.set!.call(select, category)
          select.dispatchEvent(new w.Event('change', { bubbles: true }))
          await pause()
          const t = doc.querySelector('table') as HTMLTableElement
          assert.equal(t.querySelector('thead th')!.textContent, category === 'gutter' ? 'Item' : 'Product')
          assert.equal(t.tBodies[0].rows[0].cells.length, t.tHead!.rows[0].cells.length)
          assert.equal(t.tBodies[0].rows[0].cells[2].textContent, 'Test supplier')
          if (category === 'gutter') assert.ok(t.tBodies[0].rows[0].classList.contains('stock-voided-row'))
        }
      }
    }
  } finally {
    w.unmountStock?.()
    dom.window.close()
  }
})

test('pinned inventory styles apply only to screen and keep the corner header above other cells', () => {
  const css = postcss.parse(readFileSync('src/app/(staff)/staff.css', 'utf8'))
  let count = 0
  const z: Record<string, string> = {}
  css.walkRules((rule) => {
    if (!rule.selector.includes('.stock-inventory-') && !rule.selector.includes('.stock-product-')) return
    count++
    assert.match(String((rule.parent as any)?.params ?? '') + String((rule.parent?.parent as any)?.params ?? ''), /screen/)
    rule.walkDecls('z-index', (decl) => { z[rule.selector] = decl.value })
  })
  assert.ok(count > 0)
  assert.equal(z['table.stock-inventory-table > thead > tr > th.stock-product-cell'], '4')
  assert.equal(z['table.stock-inventory-table > thead > tr > th'], '3')
})
