import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import {
  RECEIPT_PAYMENT_METHODS,
  ReceiptInputError,
  canUseReceipts,
  canVoidReceipts,
  computeReceiptBalance,
  deriveReceiptStatus,
  formatReceiptNumber,
  integerToWords,
  mapPaidByToPaymentMethod,
  nairaToWords,
  normalizeReceiptInput,
  normalizeReceiptItems,
  summarizeReceipts,
} from '../src/lib/staff/receipts.ts'

test('nairaToWords: spec examples', () => {
  assert.equal(nairaToWords(1500000), 'One Million, Five Hundred Thousand Naira Only')
  assert.equal(nairaToWords(42500.5), 'Forty-Two Thousand, Five Hundred Naira and Fifty Kobo Only')
})

test('nairaToWords: edge cases', () => {
  assert.equal(nairaToWords(0), 'Zero Naira Only')
  assert.equal(nairaToWords(1), 'One Naira Only')
  assert.equal(nairaToWords(0.05), 'Five Kobo Only')
  assert.equal(nairaToWords(105), 'One Hundred and Five Naira Only')
  assert.equal(nairaToWords(21), 'Twenty-One Naira Only')
  assert.equal(nairaToWords(1000000), 'One Million Naira Only')
  assert.equal(nairaToWords(1000001), 'One Million, One Naira Only')
  assert.equal(
    nairaToWords(1234567.89),
    'One Million, Two Hundred and Thirty-Four Thousand, Five Hundred and Sixty-Seven Naira and Eighty-Nine Kobo Only'
  )
  assert.equal(nairaToWords(2500000000), 'Two Billion, Five Hundred Million Naira Only')
  // floating point noise is rounded to kobo
  assert.equal(nairaToWords(0.1 + 0.2), 'Thirty Kobo Only')
  assert.equal(nairaToWords(-5), '')
  assert.equal(nairaToWords(Number.NaN), '')
})

test('integerToWords', () => {
  assert.equal(integerToWords(0), 'Zero')
  assert.equal(integerToWords(19), 'Nineteen')
  assert.equal(integerToWords(1100), 'One Thousand, One Hundred')
  assert.equal(integerToWords(999999), 'Nine Hundred and Ninety-Nine Thousand, Nine Hundred and Ninety-Nine')
})

test('balance and payment status', () => {
  assert.equal(computeReceiptBalance(100000, 100000), 0)
  assert.equal(computeReceiptBalance(100000, 40000), 60000)
  assert.equal(computeReceiptBalance(100000, 120000), 0) // never negative
  assert.equal(computeReceiptBalance(1000.1, 0.2), 999.9)
  assert.equal(deriveReceiptStatus(0), 'PAID')
  assert.equal(deriveReceiptStatus(0.001), 'PAID')
  assert.equal(deriveReceiptStatus(1), 'PART PAID')
})

test('receipt numbering starts at 10001, 5 digits', () => {
  assert.equal(formatReceiptNumber(10001), '10001')
  assert.equal(formatReceiptNumber(123), '00123')
  const sql = readFileSync(new URL('../migrations/0009_receipts.sql', import.meta.url), 'utf8')
  assert.match(sql, /next_number INTEGER NOT NULL DEFAULT 10001/)
  assert.match(sql, /INSERT OR IGNORE INTO receipt_sequence \(id, next_number\) VALUES \(1, 10001\)/)
})

test('normalizeReceiptInput: computes balance, status and amount in words', () => {
  const n = normalizeReceiptInput(
    {
      customerName: '  Mr Ade  ',
      description: 'Milano stone-coated roofing sheets',
      totalOrderAmount: '1,500,000',
      amountPaidNow: '750000',
      paymentMethod: 'Bank Transfer (Zenith)',
    },
    { today: '2026-12-23', receivedBy: 'Folake' }
  )
  assert.equal(n.customer_name, 'Mr Ade')
  assert.equal(n.receipt_date, '2026-12-23')
  assert.equal(n.total_order_amount, 1500000)
  assert.equal(n.amount_paid_now, 750000)
  assert.equal(n.total_paid_to_date, 750000)
  assert.equal(n.balance_remaining, 750000)
  assert.equal(n.payment_status, 'PART PAID')
  assert.equal(n.amount_in_words, 'Seven Hundred and Fifty Thousand Naira Only')
  assert.equal(n.received_by, 'Folake Shotayo')

  const full = normalizeReceiptInput(
    {
      receipt_date: '2026-12-20',
      customer_name: 'Mrs Bola',
      description: 'Gutter',
      total_order_amount: 42500.5,
      amount_paid_now: 22500.5,
      total_paid_to_date: 42500.5,
      payment_method: 'Cash',
      received_by: 'Jennifer',
      items: [{ name: 'Gutter', qty: 10, unit: 'pc', unitPrice: 4250.05, amount: 42500.5 }],
    },
    { today: '2026-12-23', receivedBy: 'Folake' }
  )
  assert.equal(full.balance_remaining, 0)
  assert.equal(full.payment_status, 'PAID')
  assert.equal(full.amount_in_words, 'Twenty-Two Thousand, Five Hundred Naira and Fifty Kobo Only')
  assert.equal(full.items.length, 1)
  assert.equal(full.items[0].unit, 'pc')
})

test('normalizeReceiptInput: validation errors', () => {
  const base = {
    customerName: 'A',
    description: 'B',
    totalOrderAmount: 100,
    amountPaidNow: 50,
    paymentMethod: 'Cash',
  }
  const opts = { today: '2026-12-23', receivedBy: 'Folake' }
  const bad = (patch: Record<string, unknown>) => () => normalizeReceiptInput({ ...base, ...patch }, opts)
  assert.throws(bad({ customerName: ' ' }), ReceiptInputError)
  assert.throws(bad({ description: '' }), ReceiptInputError)
  assert.throws(bad({ amountPaidNow: 0 }), ReceiptInputError)
  assert.throws(bad({ amountPaidNow: -1 }), ReceiptInputError)
  assert.throws(bad({ amountPaidNow: 'abc' }), ReceiptInputError)
  assert.throws(bad({ totalOrderAmount: undefined }), ReceiptInputError)
  assert.throws(bad({ totalPaidToDate: 20 }), ReceiptInputError) // less than paid now
  assert.throws(bad({ paymentMethod: '' }), ReceiptInputError)
  assert.throws(bad({ receiptDate: '23/12/2026' }), ReceiptInputError)
  assert.throws(bad({ receiptDate: '2026-02-30' }), ReceiptInputError)
})

test('normalizeReceiptItems ignores junk', () => {
  assert.deepEqual(normalizeReceiptItems(null), [])
  assert.deepEqual(normalizeReceiptItems('not json'), [])
  assert.deepEqual(normalizeReceiptItems([{ qty: 2 }, { name: 'X', quantity: '3', unit_price: '10' }]), [
    { name: 'X', qty: 3, unit: null, unitPrice: 10, amount: null },
  ])
})

test('payment methods and Paid By mapping', () => {
  assert.ok(RECEIPT_PAYMENT_METHODS.includes('Bank Transfer (Zenith)'))
  assert.ok(RECEIPT_PAYMENT_METHODS.includes('Cash'))
  assert.equal(mapPaidByToPaymentMethod('Zenith'), 'Bank Transfer (Zenith)')
  assert.equal(mapPaidByToPaymentMethod('Opay'), 'Bank Transfer (Opay)')
  assert.equal(mapPaidByToPaymentMethod('UBA'), 'Bank Transfer (UBA)')
  assert.equal(mapPaidByToPaymentMethod('POS'), 'POS')
  assert.equal(mapPaidByToPaymentMethod('Transfer'), 'Transfer')
  assert.equal(mapPaidByToPaymentMethod(''), '')
})

test('permissions: staff and admin use receipts; only admin voids', () => {
  assert.equal(canUseReceipts('admin'), true)
  assert.equal(canUseReceipts('staff'), true)
  assert.equal(canUseReceipts(null), false)
  assert.equal(canVoidReceipts('admin'), true)
  assert.equal(canVoidReceipts('staff'), false)
  assert.equal(canVoidReceipts(undefined), false)

  // API routes enforce the same rules server-side
  const voidRoute = readFileSync(new URL('../src/app/api/staff/receipts/[id]/void/route.ts', import.meta.url), 'utf8')
  assert.match(voidRoute, /requireAdminAuth\(\)/)
  for (const f of ['route.ts', 'prefill/route.ts', '[id]/route.ts']) {
    const src = readFileSync(new URL('../src/app/api/staff/receipts/' + f, import.meta.url), 'utf8')
    assert.match(src, /requireStaffAuth\(\)/, f)
  }
  const auth = readFileSync(new URL('../src/lib/staff/auth.ts', import.meta.url), 'utf8')
  assert.match(auth, /Admin access required' \}, 403/)
})

test('receipts never expose cost prices or stock quantities', () => {
  const files = [
    '../migrations/0009_receipts.sql',
    '../src/lib/staff/receipts.ts',
    '../src/components/staff/ReceiptsApp.tsx',
    '../src/components/staff/ReceiptPrintView.tsx',
    '../src/app/api/staff/receipts/route.ts',
    '../src/app/api/staff/receipts/prefill/route.ts',
    '../src/app/api/staff/receipts/[id]/route.ts',
    '../src/app/api/staff/receipts/[id]/void/route.ts',
  ]
  for (const f of files) {
    const src = readFileSync(new URL(f, import.meta.url), 'utf8')
    assert.doesNotMatch(src, /cost_price|unit_cost|stock_cost|inventory|opening_qty|current_qty/i, f)
  }
})

test('summarizeReceipts excludes voided receipts', () => {
  const s = summarizeReceipts([
    { is_voided: 0, payment_status: 'PAID', amount_paid_now: 1000 },
    { is_voided: 0, payment_status: 'PART PAID', amount_paid_now: 250.5 },
    { is_voided: 1, payment_status: 'PAID', amount_paid_now: 9999 },
  ])
  assert.deepEqual(s, { count: 2, totalCollected: 1250.5, paidCount: 1, partPaidCount: 1, voidedCount: 1 })
})
