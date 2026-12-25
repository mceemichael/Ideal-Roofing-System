import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import {
  buildInvoicePdfTitle,
  buildReceiptPdfTitle,
  sanitizeFilenamePart,
} from '../src/lib/staff/pdf-filename.ts'

// ---------------------------------------------------------------- Proforma Invoices

test('stone-coated PI: tile profile from line items', () => {
  assert.equal(
    buildInvoicePdfTitle({
      customer_name: 'Ms Modupe',
      invoice_number: 38003,
      category_key: 'stone-coated',
      service_desc: 'Supply And Installation Of Stone Coated Milano',
      items: [{ item_name: 'Milano' }, { item_name: 'Gerard Flatsheet' }],
    }),
    'Ms Modupe_PI_Milano_38003',
  )
  assert.equal(
    buildInvoicePdfTitle({
      customer_name: 'RCCG Roofer',
      invoice_number: 38011,
      category_key: 'stone-coated',
      items: [{ item_name: 'Bond 0.55mm Black' }, { item_name: 'Gerard Flatsheet' }],
    }),
    'RCCG Roofer_PI_Bond_38011',
  )
  assert.equal(
    buildInvoicePdfTitle({ customer_name: 'Jide', invoice_number: 3781199, category_key: 'stone_coated', items: ['Stonetile Bond 0.55mm'] }),
    'Jide_PI_Bond_3781199',
  )
})

test('stone-coated PI: Shingle, Romania, Roman, Classic, Wood Shake (canonical casing)', () => {
  const base = { customer_name: 'Ada', invoice_number: 38020, category_key: 'stone-coated' }
  assert.equal(buildInvoicePdfTitle({ ...base, items: ['SHINGLE 0.55mm - Black'] }), 'Ada_PI_Shingle_38020')
  assert.equal(buildInvoicePdfTitle({ ...base, items: ['romania 0.55mm - Black'] }), 'Ada_PI_Romania_38020')
  assert.equal(buildInvoicePdfTitle({ ...base, items: ['Roman 0.55mm - Black'] }), 'Ada_PI_Roman_38020')
  assert.equal(buildInvoicePdfTitle({ ...base, items: ['Classic 0.55mm'] }), 'Ada_PI_Classic_38020')
  assert.equal(buildInvoicePdfTitle({ ...base, items: ['Wood Shake 0.55mm - Black'] }), 'Ada_PI_Wood Shake_38020')
})

test('stone-coated PI: profile priority order, items before service description', () => {
  const base = { customer_name: 'Ada', invoice_number: 38021, category_key: 'stone-coated' }
  assert.equal(buildInvoicePdfTitle({ ...base, items: ['Bond 0.55mm', 'Milano'] }), 'Ada_PI_Milano_38021')
  assert.equal(buildInvoicePdfTitle({ ...base, items: ['Romania 0.55mm'] }), 'Ada_PI_Romania_38021')
  assert.equal(
    buildInvoicePdfTitle({ ...base, items: ['Gerard Flatsheet'], service_desc: 'Supply Of Stone Coated Bond' }),
    'Ada_PI_Bond_38021',
  )
})

test('stone-coated PI: fallback Stone-Coated when no profile is named', () => {
  assert.equal(
    buildInvoicePdfTitle({
      customer_name: 'Ada',
      invoice_number: 38022,
      category_key: 'stone-coated',
      service_desc: 'Supply And Installation Of Stone Coated',
      items: ['Gerard Flatsheet', 'Ridge Cap'],
    }),
    'Ada_PI_Stone-Coated_38022',
  )
})

test('aluminium PI: Longspan (incl. Normal Longspan), Steptiles, Metcoppo, fallback Aluminium', () => {
  assert.equal(
    buildInvoicePdfTitle({
      customer_name: 'Dasco Engineering Industries Nig Ltd',
      invoice_number: 28004,
      category_key: 'aluminium',
      items: ['Longspan (0.70mm Caliper Grade)', 'Aluminium Flashing', 'Transportation'],
    }),
    'Dasco Engineering Industries Nig Ltd_PI_Longspan_28004',
  )
  assert.equal(
    buildInvoicePdfTitle({ customer_name: 'Bola', invoice_number: 28005, category_key: 'aluminium', items: ['Normal Longspan 0.55mm'] }),
    'Bola_PI_Longspan_28005',
  )
  assert.equal(
    buildInvoicePdfTitle({ customer_name: 'Bola', invoice_number: 28006, category_key: 'aluminium', items: ['Steptiles 0.55mm'] }),
    'Bola_PI_Steptiles_28006',
  )
  assert.equal(
    buildInvoicePdfTitle({ customer_name: 'Bola', invoice_number: 28007, category_key: 'aluminium', items: ['Metcoppo'] }),
    'Bola_PI_Metcoppo_28007',
  )
  assert.equal(
    buildInvoicePdfTitle({ customer_name: 'Bola', invoice_number: 28008, category_key: 'aluminium', items: ['Aluminium Flashing', 'Aluminium Gutter'] }),
    'Bola_PI_Aluminium_28008',
  )
})

test('water collector, roof paint and alu zinc PIs', () => {
  assert.equal(
    buildInvoicePdfTitle({
      customer_name: 'Ms Modupe',
      invoice_number: 67933,
      category_key: 'water-collector',
      items: ['Rain Gutter', 'Pipe', 'Hanger'],
    }),
    'Ms Modupe_PI_Water Collector_67933',
  )
  assert.equal(
    buildInvoicePdfTitle({ customer_name: 'Tommy-Tek', invoice_number: 37111, category_key: 'roof-paint', items: ['4L Roof Paint'] }),
    'Tommy-Tek_PI_Roof_Paint_37111',
  )
  assert.equal(
    buildInvoicePdfTitle({ customer_name: 'Tommy_Tek', invoice_number: 37109, category_key: 'roof-paint', items: ['20L Paint'] }),
    'Tommy_Tek_PI_Roof_Paint_37109',
  )
  assert.equal(
    buildInvoicePdfTitle({ customer_name: 'Kemi', invoice_number: 48001, category_key: 'alu-zinc', items: ['Alu Zinc 0.20mm - Black'] }),
    'Kemi_PI_Alu Zinc_48001',
  )
})

test('PI with unknown category falls back to Order', () => {
  assert.equal(
    buildInvoicePdfTitle({ customer_name: 'Kemi', invoice_number: 99001, category_key: 'misc', items: ['Something'] }),
    'Kemi_PI_Order_99001',
  )
})

// ---------------------------------------------------------------- E-Receipts

test('single-PI receipt uses the linked PI category and items', () => {
  assert.equal(
    buildReceiptPdfTitle({
      customer_name: 'Ms Modupe',
      receipt_number: '10004',
      description: 'Supply And Installation Of Stone Coated Milano — Colour: Black',
      items: [{ name: 'Milano' }],
      linked_invoices: [{ invoice_number: 38003, category_key: 'stone-coated', items: ['Milano', 'Gerard Flatsheet'] }],
    }),
    'Ms Modupe_Receipt_Milano_10004',
  )
  assert.equal(
    buildReceiptPdfTitle({
      customer_name: 'Tommy-Tek',
      receipt_number: '10005',
      description: 'Supply Of Roof Paint — Colour: Black',
      items: [{ name: '4L Roof Paint' }],
      linked_invoices: [{ invoice_number: 37111, category_key: 'roof-paint', items: ['4L Roof Paint'] }],
    }),
    'Tommy-Tek_Receipt_Roof_Paint_10005',
  )
  assert.equal(
    buildReceiptPdfTitle({
      customer_name: 'RCCG Root of David Parish',
      receipt_number: '10006',
      linked_invoices: [{ invoice_number: 38007, category_key: 'stone-coated', items: ['Bond 0.55mm - Black'] }],
    }),
    'RCCG Root of David Parish_Receipt_Bond_10006',
  )
})

test('receipt without linked PI derives product from description / items / category', () => {
  assert.equal(
    buildReceiptPdfTitle({
      customer_name: 'Dasco Engineering Industries Nig Ltd',
      receipt_number: '10008',
      description: 'Supply of Aluminium Roofing Sheet — Colour: Stucco',
      items: [{ name: 'Longspan (0.70mm Caliper Grade)' }, { name: 'Aluminium Flashing' }],
    }),
    'Dasco Engineering Industries Nig Ltd_Receipt_Longspan_10008',
  )
  assert.equal(
    buildReceiptPdfTitle({ customer_name: 'Ms Modupe', receipt_number: '10009', description: 'Supply And Installation of Rain Gutter' }),
    'Ms Modupe_Receipt_Water Collector_10009',
  )
  assert.equal(
    buildReceiptPdfTitle({ customer_name: 'Kemi', receipt_number: '10010', category: 'Alu Zinc', description: '' }),
    'Kemi_Receipt_Alu Zinc_10010',
  )
  assert.equal(
    buildReceiptPdfTitle({
      customer_name: 'Ada',
      receipt_number: '10011',
      allocations: [{ pi_number: '38030', category_name: 'Stone-coated' }],
      items: [{ name: 'Shingle 0.55mm - Black' }],
    }),
    'Ada_Receipt_Shingle_10011',
  )
})

test('receipt with missing description/category falls back to Payment', () => {
  assert.equal(
    buildReceiptPdfTitle({ customer_name: 'Walk-in', receipt_number: '10012', description: '', items: [] }),
    'Walk-in_Receipt_Payment_10012',
  )
  assert.equal(buildReceiptPdfTitle({ customer_name: 'Walk-in', receipt_number: '10013' }), 'Walk-in_Receipt_Payment_10013')
})

test('multi-PI combined receipt: same product once, different products combined cleanly', () => {
  assert.equal(
    buildReceiptPdfTitle({
      customer_name: 'Ms Modupe',
      receipt_number: '10014',
      allocations: [
        { pi_number: '38003', category_name: 'Stone-coated' },
        { pi_number: '38012', category_name: 'Stone-coated' },
      ],
      linked_invoices: [
        { invoice_number: 38003, category_key: 'stone-coated', items: ['Milano'] },
        { invoice_number: 38012, category_key: 'stone-coated', items: ['Milano'] },
      ],
    }),
    'Ms Modupe_Receipt_Milano_10014',
  )
  assert.equal(
    buildReceiptPdfTitle({
      customer_name: 'Ms Modupe',
      receipt_number: '10015',
      allocations: [
        { pi_number: '38003', category_name: 'Stone-coated' },
        { pi_number: '67933', category_name: 'Water Collector' },
      ],
      linked_invoices: [
        { invoice_number: 38003, category_key: 'stone-coated', items: ['Milano'] },
        { invoice_number: 67933, category_key: 'water-collector', items: ['Rain Gutter'] },
      ],
    }),
    'Ms Modupe_Receipt_Milano_Water Collector_10015',
  )
  // No linked PI data: fall back to allocation categories.
  assert.equal(
    buildReceiptPdfTitle({
      customer_name: 'Ms Modupe',
      receipt_number: '10016',
      description: 'Combined payment',
      allocations: [
        { pi_number: '38040', category_name: 'Stone-coated' },
        { pi_number: '67933', category_name: 'Water Collector' },
      ],
    }),
    'Ms Modupe_Receipt_Stone-Coated_Water Collector_10016',
  )
})

// ---------------------------------------------------------------- sanitization

test('sanitization strips illegal filename characters and keeps spaces, hyphens, underscores, inner dots', () => {
  assert.equal(sanitizeFilenamePart('A/B\\C:D*E?F"G<H>I|J'), 'ABCDEFGHIJ')
  assert.equal(sanitizeFilenamePart('Arc. Seyi'), 'Arc. Seyi')
  assert.equal(sanitizeFilenamePart('  Ms   Modupe  '), 'Ms Modupe')
  assert.equal(sanitizeFilenamePart('..Ms Modupe...'), 'Ms Modupe')
  assert.equal(sanitizeFilenamePart('Mr\tOla\nBello'.replace('\\t', '\t').replace('\\n', '\n')), 'Mr Ola Bello')
  assert.equal(sanitizeFilenamePart('Tommy-Tek_Ltd'), 'Tommy-Tek_Ltd')
})

test('client names with unsafe characters are cleaned in the full file name', () => {
  assert.equal(
    buildInvoicePdfTitle({
      customer_name: 'RCCG/Root: "David" <Parish>?',
      invoice_number: 38007,
      category_key: 'stone-coated',
      items: ['Bond 0.55mm - Black'],
    }),
    'RCCGRoot David Parish_PI_Bond_38007',
  )
  assert.equal(
    buildInvoicePdfTitle({ customer_name: 'Arc.  Seyi', invoice_number: 3781138, category_key: 'stone-coated', items: ['Milano'] }),
    'Arc. Seyi_PI_Milano_3781138',
  )
  assert.equal(
    buildReceiptPdfTitle({ customer_name: '   ', receipt_number: '10017', description: 'Roof paint' }),
    'Client_Receipt_Roof_Paint_10017',
  )
})

// ---------------------------------------------------------------- wiring

test('both print views set document.title and both print routes export generateMetadata', () => {
  for (const f of ['src/components/staff/InvoicePrintView.tsx', 'src/components/staff/ReceiptPrintView.tsx']) {
    const src = readFileSync(new URL('../' + f, import.meta.url), 'utf8')
    assert.match(src, /usePdfFilenameTitle\(pdfTitle\)/, f)
    assert.match(src, /applyPdfFilenameTitle\(pdfTitle\)\s*\n\s*printNow\(\)/, f)
  }
  for (const f of [
    'src/app/(staff)/staff/invoices/[id]/print/page.tsx',
    'src/app/(staff)/staff/receipts/[id]/print/page.tsx',
  ]) {
    const src = readFileSync(new URL('../' + f, import.meta.url), 'utf8')
    assert.match(src, /export async function generateMetadata/, f)
    assert.match(src, /absolute:/, f)
  }
})
