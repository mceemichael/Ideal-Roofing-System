import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'

const read = (f: string) => readFileSync('src/components/staff/' + f, 'utf8')

// Tall staff popups must stay inside the viewport: backdrop does not scroll,
// the panel is capped to the dynamic viewport height, and only the middle body scrolls.
const tall: Array<[string, string]> = [
  ['SalesApp.tsx', 'sales-editor'],
  ['ReceiptsApp.tsx', 'receipt-form'],
  ['InvoiceHistoryTab.tsx', 'invoice-detail'],
]

for (const [file, modal] of tall) {
  test(`${file}: ${modal} popup is viewport-capped with its own scroll body`, () => {
    const src = read(file)
    const i = src.indexOf(`data-modal="${modal}"`)
    assert.ok(i > 0, 'modal marker present')
    const start = src.lastIndexOf('<div', i)
    const backdrop = src.slice(start, src.indexOf('>', i))
    assert.match(backdrop, /overflow-hidden/)
    assert.doesNotMatch(backdrop, /overflow-y-auto/)
    assert.doesNotMatch(backdrop, /items-start/)
    const block = src.slice(start, start + 2500)
    assert.match(block, /max-h-\[calc\(100dvh-1rem\)\] sm:max-h-\[calc\(100dvh-2rem\)\]/)
    assert.match(block, /flex flex-col overflow-hidden/)
    assert.match(src, new RegExp(`data-modal-body="${modal}"`))
    assert.match(src, /flex-1 min-h-0 overflow-y-auto overscroll-contain/)
  })
}

test('no staff popup uses a scrolling backdrop that can clip the top', () => {
  for (const f of ['SalesApp.tsx', 'ReceiptsApp.tsx', 'InvoiceHistoryTab.tsx', 'UsersTab.tsx', 'StaffPortalApp.tsx']) {
    const src = read(f)
    for (const m of src.matchAll(/className="fixed inset-0[^"]*"/g)) {
      assert.doesNotMatch(m[0], /overflow-y-auto/, `${f}: ${m[0]}`)
      assert.doesNotMatch(m[0], /sm:items-center|items-start/, `${f}: ${m[0]}`)
    }
  }
})

test('Sales and Receipt popups lock background page scroll while open', () => {
  assert.match(read('SalesApp.tsx'), /if \(!editorOpen[\s\S]{0,200}document\.body\.style\.overflow = 'hidden'/)
  assert.match(read('ReceiptsApp.tsx'), /if \(!formOpen[\s\S]{0,200}document\.body\.style\.overflow = 'hidden'/)
})
