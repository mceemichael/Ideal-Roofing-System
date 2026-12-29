import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import {
  MIN_ONE_PAGE_SCALE,
  ONE_PAGE_TARGET_HEIGHT_PX,
  computeOnePageScale,
  MEASURE_IFRAME_WIDTH_PX,
  PRINT_COMPACT_CLASS,
  PRINT_CONTENT_WIDTH_MM,
  ZOOM_SAFETY_MARGIN,
  computePrintZoom,
} from '../src/lib/staff/print-one-page.ts'

const PX_PER_MM = 96 / 25.4

test('target height is a safe ~281mm (below the 285mm printable area with 6mm margins)', () => {
  assert.ok(ONE_PAGE_TARGET_HEIGHT_PX > 1055 && ONE_PAGE_TARGET_HEIGHT_PX < 1070, String(ONE_PAGE_TARGET_HEIGHT_PX))
  assert.ok(ONE_PAGE_TARGET_HEIGHT_PX < (297 - 12) * PX_PER_MM)
})

test('short PI fits at scale 1', () => {
  assert.equal(computeOnePageScale(780), 1)
})

test('medium PI fits at scale 1', () => {
  assert.equal(computeOnePageScale(1000), 1)
  assert.equal(computeOnePageScale(ONE_PAGE_TARGET_HEIGHT_PX), 1)
  assert.equal(computeOnePageScale(ONE_PAGE_TARGET_HEIGHT_PX + 0.8), 1)
})

test('long PI is scaled down and the scaled height fits the target', () => {
  for (const h of [1096, 1123, 1261, 1500, 1900]) {
    const s = computeOnePageScale(h)
    assert.ok(s < 1, h + ' -> ' + s)
    assert.ok(h * s <= ONE_PAGE_TARGET_HEIGHT_PX + 0.001, h + ' scaled ' + h * s)
  }
})

test('25-line PI scales down cleanly but stays readable', () => {
  // ~25 item rows (~30px each) on top of ~800px of fixed sections
  const h = 800 + 25 * 30
  const s = computeOnePageScale(h)
  assert.ok(s < 1 && s > 0.6, String(s))
  assert.ok(h * s <= ONE_PAGE_TARGET_HEIGHT_PX)
})

test('floor bound: never below MIN_ONE_PAGE_SCALE', () => {
  assert.equal(computeOnePageScale(100000), MIN_ONE_PAGE_SCALE)
})

test('custom target height is honoured', () => {
  assert.equal(computeOnePageScale(500, 1000), 1)
  assert.equal(computeOnePageScale(2000, 1000), 0.5)
})

test('edge cases return 1', () => {
  for (const bad of [0, -10, NaN, Infinity, -Infinity]) {
    assert.equal(computeOnePageScale(bad), 1)
    assert.equal(computeOnePageScale(1200, bad), 1)
  }
})

const css = readFileSync(new URL('../src/app/(staff)/staff.css', import.meta.url), 'utf8')
const invoice = readFileSync(new URL('../src/components/staff/InvoicePrintView.tsx', import.meta.url), 'utf8')
const receipt = readFileSync(new URL('../src/components/staff/ReceiptPrintView.tsx', import.meta.url), 'utf8')
const layout = readFileSync(new URL('../src/app/(staff)/layout.tsx', import.meta.url), 'utf8')

test('@page is A4 portrait with 6mm margins', () => {
  assert.match(css, /@page\s*\{[^}]*size:\s*A4 portrait;[^}]*margin:\s*6mm;/)
})

test('print CSS neutralises full-viewport heights and tightens spacing', () => {
  const printBlock = css.slice(css.indexOf('@media print'))
  assert.match(printBlock, /min-height:\s*0 !important/)
  assert.match(printBlock, /\.print-page-shell/)
  assert.match(printBlock, /\.print-fit-wrapper/)
  assert.doesNotMatch(css, /min-h-\[297mm\]/)
})

for (const [name, src] of [
  ['PI', invoice],
  ['Receipt', receipt],
] as const) {
  test(name + ' print view wires the one-page auto-fit', () => {
    assert.match(src, /useOnePagePrint/)
    // Print button sets the PDF file name, then calls printNow (which fits one page and prints)
    assert.match(src, /applyPdfFilenameTitle\(pdfTitle\)\s*\n\s*printNow\(\)/)
    assert.match(src, /className="print-fit-wrapper/)
    assert.match(src, /ref=\{wrapperRef\}/)
    assert.match(src, /ref=\{sheetRef\}/)
    assert.match(src, /print-page-shell/)
    assert.match(src, /print:min-h-0/)
    assert.doesNotMatch(src, /window\.print\(\)/)
    assert.doesNotMatch(src, /min-h-\[297mm\]/)
  })

  test(name + ' keeps the approved brand design', () => {
    for (const token of ['#bf8f00', '#f2f2f2', '#DADADA', '#828288', '#ffc000', '#2c2c2c', 'THANK_YOU_TEXT', 'invoice-sheet']) {
      assert.ok(src.includes(token), name + ' missing ' + token)
    }
  })
}

test('PI keeps bank account colour and column widths', () => {
  assert.ok(invoice.includes('#d6336c'))
  for (const w of ['w-[48%]', 'w-[12%]', 'w-[10%]', 'w-[14%]', 'w-[16%]']) assert.ok(invoice.includes(w))
  assert.ok(invoice.includes('PROFORMA INVOICE'))
})

test('receipt keeps PAID badge and stamp', () => {
  assert.ok(receipt.includes('PART PAID'))
  assert.ok(receipt.includes('receipt-stamp'))
})

test('staff body min-h-screen is overridden by print CSS', () => {
  assert.ok(layout.includes('min-h-screen'))
  const printBlock = css.slice(css.indexOf('@media print'))
  assert.match(printBlock, /html,\s*body\s*\{[^}]*min-height:\s*0 !important/)
})

// ---- Mobile / iPhone print fix (receipt #10014) ----
const fitSrc = readFileSync(new URL('../src/lib/staff/print-one-page.ts', import.meta.url), 'utf8')

test('A4 printable width is 198mm and the measuring iframe is A4 wide (~794px)', () => {
  assert.equal(PRINT_CONTENT_WIDTH_MM, 198)
  assert.ok(MEASURE_IFRAME_WIDTH_PX >= 790 && MEASURE_IFRAME_WIDTH_PX <= 796, String(MEASURE_IFRAME_WIDTH_PX))
  assert.ok(MEASURE_IFRAME_WIDTH_PX > 640, 'iframe must be wider than the sm: breakpoint')
})

test('print zoom applies a safety margin and respects the floor', () => {
  assert.equal(computePrintZoom(900), 1)
  const z = computePrintZoom(1500)
  assert.ok(z < computeOnePageScale(1500))
  assert.ok(Math.abs(z - computeOnePageScale(1500) * ZOOM_SAFETY_MARGIN) < 0.002)
  assert.ok(1500 * z <= ONE_PAGE_TARGET_HEIGHT_PX)
  assert.equal(computePrintZoom(100000), MIN_ONE_PAGE_SCALE)
  assert.equal(ZOOM_SAFETY_MARGIN, 0.97)
})

test('fit measures in a hidden A4-width iframe with unwrapped @media print rules', () => {
  assert.match(fitSrc, /createElement\('iframe'\)/)
  assert.match(fitSrc, /data-print-measure-frame/)
  assert.match(fitSrc, /MEASURE_IFRAME_WIDTH_PX/)
  assert.match(fitSrc, /PRINT_CONTENT_WIDTH_MM \+ 'mm'/)
  assert.match(fitSrc, /isPrintMedia/)
  assert.match(fitSrc, /collectMeasureCss/)
})

test('fit uses CSS zoom (not transform) and compact density, and never clips the wrapper', () => {
  assert.equal(PRINT_COMPACT_CLASS, 'print-compact')
  assert.ok(fitSrc.includes("setProperty('zoom'"))
  assert.ok(!fitSrc.includes("setProperty('transform'"))
  assert.ok(!fitSrc.includes("setProperty('height'"))
  assert.ok(!fitSrc.includes("setProperty('overflow'"))
  assert.match(fitSrc, /classList\.add\(PRINT_COMPACT_CLASS\)/)
})

test('print CSS does not force .invoice-sheet width (which shrank scaled sheets to ~60%)', () => {
  const printBlock = css.slice(css.indexOf('@media print')).replace(/\/\*[\s\S]*?\*\//g, '')
  assert.doesNotMatch(printBlock, /\.invoice-sheet\s*\{[^}]*width:\s*100%\s*!important/)
  assert.doesNotMatch(printBlock, /max-width:\s*100%\s*!important/)
})

test('print CSS lets tall sections and the wrapper break, keeps rows together, repeats thead', () => {
  const printBlock = css.slice(css.indexOf('@media print'))
  assert.doesNotMatch(printBlock, /\.print-fit-wrapper\s*\{[^}]*break-inside:\s*avoid/)
  assert.match(printBlock, /\.invoice-sheet section\s*\{[^}]*break-inside:\s*auto/)
  assert.doesNotMatch(printBlock, /\.invoice-sheet section,\s*\}/)
  assert.match(printBlock, /\.invoice-sheet tr,[^{]*\{[^}]*break-inside:\s*avoid/)
  assert.match(printBlock, /thead\s*\{\s*display:\s*table-header-group;/)
  assert.match(printBlock, /\.print-fit-wrapper\s*\{[^}]*overflow:\s*visible !important/)
})

test('compact print density rules exist for long PIs / receipts', () => {
  assert.match(css, /\.invoice-sheet\.print-compact \.invoice-items-table th/)
  assert.match(css, /\.invoice-sheet\.print-compact > header img/)
  assert.match(css, /\.invoice-sheet\.print-compact \.receipt-stamp/)
  assert.match(css, /\.invoice-sheet\.print-compact \[aria-label\^="QR code"\]/)
})
