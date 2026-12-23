import assert from 'node:assert/strict'
import test from 'node:test'
import {
  computeDepositBalance,
  computeInvoiceTotals,
  computeLineAmount,
} from '../src/lib/staff/math.ts'
import {
  generateSessionToken,
  hashPassword,
  sha256Hex,
  timingSafeEqualString,
  verifyPassword,
} from '../src/lib/staff/crypto.ts'

test('computeLineAmount computes integer NGN totals accurately', () => {
  assert.equal(computeLineAmount(477, 5000), 2_385_000)
  assert.equal(computeLineAmount(1.5, 4750), 7_125)
  assert.equal(computeLineAmount(1, 0), 0)
  assert.throws(() => computeLineAmount(0, 5000))
  assert.throws(() => computeLineAmount(-2, 5000))
  assert.throws(() => computeLineAmount(2, -100))
})

test('computeInvoiceTotals calculates subtotal, fixed discount, percent discount, and caps at zero', () => {
  const baseItems = [
    { itemName: 'Stonetile Bond 0.55mm', quantity: 477, unit: 'sqm', unitPrice: 5000, isCustom: false },
    { itemName: 'Gerard Nail', quantity: 6, unit: 'pack', unitPrice: 9000, isCustom: false },
    { itemName: 'Installation', quantity: 1, unit: 'lot', unitPrice: 230000, isCustom: true },
  ]

  // No discount
  const none = computeInvoiceTotals(baseItems, 'none', 0)
  assert.equal(none.subtotal, 2_669_000)
  assert.equal(none.discountAmount, 0)
  assert.equal(none.totalCost, 2_669_000)

  // Fixed discount
  const fixed = computeInvoiceTotals(baseItems, 'fixed', 69_000)
  assert.equal(fixed.subtotal, 2_669_000)
  assert.equal(fixed.discountAmount, 69_000)
  assert.equal(fixed.totalCost, 2_600_000)

  // Fixed discount exceeding subtotal is capped at subtotal (total never negative)
  const capped = computeInvoiceTotals(baseItems, 'fixed', 9_999_999)
  assert.equal(capped.discountAmount, 2_669_000)
  assert.equal(capped.totalCost, 0)

  // Percentage discount
  const pct = computeInvoiceTotals(baseItems, 'percent', 10)
  assert.equal(pct.discountAmount, 266_900)
  assert.equal(pct.totalCost, 2_402_100)

  // Invalid percent > 100 throws
  assert.throws(() => computeInvoiceTotals(baseItems, 'percent', 105))
  // Empty items throws
  assert.throws(() => computeInvoiceTotals([], 'none', 0))
})

test('computeDepositBalance calculates server-side remaining balance safely', () => {
  assert.equal(computeDepositBalance(5_054_300, 2_528_000), 2_526_300)
  assert.equal(computeDepositBalance(2_100_000, 2_100_000), 0)
  assert.equal(computeDepositBalance(1_000_000, 1_500_000), 0)
  assert.throws(() => computeDepositBalance(-1, 0))
  assert.throws(() => computeDepositBalance(1000, -5))
})

test('Web Crypto PBKDF2 password hashing and constant-time verification', async () => {
  const { hashHex, saltHex } = await hashPassword('IdealRoofing#2026')
  assert.equal(hashHex.length, 64)
  assert.equal(saltHex.length, 32)

  // Correct password verifies
  assert.equal(await verifyPassword('IdealRoofing#2026', hashHex, saltHex), true)
  // Wrong password fails
  assert.equal(await verifyPassword('WrongPassword!2026', hashHex, saltHex), false)
  // Per-user random salt produces distinct hashes for identical password
  const second = await hashPassword('IdealRoofing#2026')
  assert.notEqual(second.saltHex, saltHex)
  assert.notEqual(second.hashHex, hashHex)

  // Short password rejected
  await assert.rejects(() => hashPassword('short'))
})

test('Session token generation, SHA-256 hashing, and constant-time string compare', async () => {
  const t1 = generateSessionToken()
  const t2 = generateSessionToken()
  assert.ok(t1.length >= 40)
  assert.notEqual(t1, t2)

  const h1 = await sha256Hex(t1)
  const h1Again = await sha256Hex(t1)
  assert.equal(h1.length, 64)
  assert.equal(h1, h1Again)

  assert.equal(timingSafeEqualString('secret-token', 'secret-token'), true)
  assert.equal(timingSafeEqualString('secret-token', 'secret-tokeN'), false)
  assert.equal(timingSafeEqualString('short', 'longer-string'), false)
})

import { buildInvoiceDuplicateDraft, isNegotiatedRate } from '../src/lib/staff/duplicate.ts'

test('buildInvoiceDuplicateDraft copies details, refreshes locked prices, and falls back for inactive items', () => {
  const invoice = {
    invoice_number: 38001,
    category_key: 'stone-coated',
    customer_name: 'Mr Adewale',
    customer_location: 'Lekki',
    customer_state: 'Lagos State',
    customer_phone: '08012345678',
    service_desc: 'Supply of stone-coated roof',
    gauge: '0.55mm',
    further_specs: 'New Zealand Standard',
    colour: 'Black',
    discount_type: 'percent',
    discount_value: 5,
  }
  const prices = [
    { id: 'p-bond', category_key: 'stone-coated', name: 'Bond 0.55mm', unit: 'sqm', unit_price: 5500, active: 1 },
    { id: 'p-old', category_key: 'stone-coated', name: 'Old Tile', unit: 'sqm', unit_price: 4000, active: 0 },
    { id: 'p-alu', category_key: 'aluminium', name: 'Longspan', unit: 'm', unit_price: 3000, active: 1 },
  ]
  const items = [
    { price_item_id: 'p-bond', item_name: 'Bond 0.55mm', quantity: 120, unit: 'sqm', unit_price: 5000, is_custom: 0 },
    { price_item_id: 'p-old', item_name: 'Old Tile', quantity: 10, unit: 'sqm', unit_price: 4000, is_custom: 0 },
    { price_item_id: 'p-gone', item_name: 'Removed Item', quantity: 2, unit: 'pcs', unit_price: 750, is_custom: 0 },
    { price_item_id: null, item_name: 'Installation', quantity: 1, unit: 'lot', unit_price: 230000, is_custom: 1 },
  ]

  const draft = buildInvoiceDuplicateDraft(invoice, items, prices)
  assert.equal(draft.sourceInvoiceNumber, 38001)
  assert.equal(draft.categoryKey, 'stone-coated')
  assert.equal(draft.customerName, 'Mr Adewale')
  assert.equal(draft.customerLocation, 'Lekki')
  assert.equal(draft.customerState, 'Lagos State')
  assert.equal(draft.customerPhone, '08012345678')
  assert.equal(draft.serviceDesc, 'Supply of stone-coated roof')
  assert.equal(draft.gauge, '0.55mm')
  assert.equal(draft.furtherSpecs, 'New Zealand Standard')
  assert.equal(draft.colour, 'Black')
  assert.equal(draft.discountType, 'percent')
  assert.equal(draft.discountValue, '5')
  assert.equal('issueDate' in draft, false)
  assert.equal('preparedBy' in draft, false)

  assert.equal(draft.lines.length, 4)
  // Active price item: keeps the original agreed rate (5000); current list (5500) shown alongside
  assert.deepEqual(draft.lines[0], {
    isCustom: false,
    priceItemId: 'p-bond',
    itemName: 'Bond 0.55mm',
    quantity: '120',
    unit: 'sqm',
    unitPrice: '5000',
    listUnitPrice: '5500',
    convertedFromInactivePriceItem: false,
  })
  // Deactivated and removed price items fall back to custom lines with original values
  assert.equal(draft.lines[1].isCustom, true)
  assert.equal(draft.lines[1].convertedFromInactivePriceItem, true)
  assert.equal(draft.lines[1].itemName, 'Old Tile')
  assert.equal(draft.lines[1].unitPrice, '4000')
  assert.equal(draft.lines[2].isCustom, true)
  assert.equal(draft.lines[2].convertedFromInactivePriceItem, true)
  assert.equal(draft.lines[2].itemName, 'Removed Item')
  assert.equal(draft.lines[2].quantity, '2')
  assert.equal(draft.lines[2].unit, 'pcs')
  assert.equal(draft.lines[2].unitPrice, '750')
  // Custom line copied as-is
  assert.equal(draft.lines[3].isCustom, true)
  assert.equal(draft.lines[3].convertedFromInactivePriceItem, false)
  assert.equal(draft.lines[3].itemName, 'Installation')
  assert.equal(draft.lines[3].unitPrice, '230000')
  assert.equal(draft.lines[3].listUnitPrice, null)
  assert.equal(draft.lines[1].listUnitPrice, null)

  const noDiscount = buildInvoiceDuplicateDraft(
    { ...invoice, discount_type: 'none', discount_value: 0 },
    [],
    prices
  )
  assert.equal(noDiscount.discountType, 'none')
  assert.equal(noDiscount.discountValue, '0')
  assert.equal(noDiscount.lines.length, 0)
})

test('isNegotiatedRate flags price-list lines billed away from the recorded list price', () => {
  assert.equal(isNegotiatedRate({ is_custom: 0, unit_price: 4700, list_unit_price: 4750 }), true)
  assert.equal(isNegotiatedRate({ is_custom: 0, unit_price: 4750, list_unit_price: 4750 }), false)
  // Custom lines and pre-migration rows (no recorded list price) are never flagged
  assert.equal(isNegotiatedRate({ is_custom: 1, unit_price: 4700, list_unit_price: 4750 }), false)
  assert.equal(isNegotiatedRate({ is_custom: 0, unit_price: 4700, list_unit_price: null }), false)
  assert.equal(isNegotiatedRate({ is_custom: 0, unit_price: 4700 }), false)
})

test('duplicating keeps a negotiated per-item rate and exposes the current master list price', () => {
  const invoice = {
    invoice_number: 38002,
    category_key: 'stone-coated',
    customer_name: 'Mrs Bello',
    customer_location: '',
    customer_state: 'Lagos State',
    customer_phone: '',
    service_desc: '',
    gauge: '',
    further_specs: '',
    colour: '',
    discount_type: 'none',
    discount_value: 0,
  }
  const prices = [
    { id: 'p-gutter', category_key: 'stone-coated', name: 'Rain Gutter', unit: 'm', unit_price: 4750, active: 1 },
  ]
  const draft = buildInvoiceDuplicateDraft(
    invoice,
    [
      { price_item_id: 'p-gutter', item_name: 'Rain Gutter', quantity: 30, unit: 'm', unit_price: 4700, is_custom: 0, list_unit_price: 4750 },
    ],
    prices
  )
  assert.equal(draft.lines[0].isCustom, false)
  assert.equal(draft.lines[0].priceItemId, 'p-gutter')
  assert.equal(draft.lines[0].unitPrice, '4700')
  assert.equal(draft.lines[0].listUnitPrice, '4750')
})

import {
  buildVerifyUrl,
  formatVoidedDate,
  generateVerifyToken,
  getVerificationState,
  isValidVerifyTokenFormat,
} from '../src/lib/staff/verify.ts'

test('generateVerifyToken returns unique 32-char lowercase hex tokens', () => {
  const seen = new Set<string>()
  for (let i = 0; i < 200; i++) {
    const t = generateVerifyToken()
    assert.match(t, /^[0-9a-f]{32}$/)
    assert.equal(isValidVerifyTokenFormat(t), true)
    seen.add(t)
  }
  assert.equal(seen.size, 200)
})

test('isValidVerifyTokenFormat rejects malformed or guessable codes', () => {
  assert.equal(isValidVerifyTokenFormat('invalid-test-token'), false)
  assert.equal(isValidVerifyTokenFormat('38001'), false)
  assert.equal(isValidVerifyTokenFormat('ABCDEF0123456789ABCDEF0123456789'), false)
  assert.equal(isValidVerifyTokenFormat('abcdef0123456789abcdef012345678'), false)
  assert.equal(isValidVerifyTokenFormat(null), false)
})

test('getVerificationState maps active, voided, and unknown invoices', () => {
  const token = 'abcdef0123456789abcdef0123456789'
  assert.equal(getVerificationState(token, { status: 'active' }), 'authentic')
  assert.equal(getVerificationState(token, { status: 'void' }), 'void')
  assert.equal(getVerificationState(token, null), 'not_found')
  assert.equal(getVerificationState('invalid-test-token', { status: 'active' }), 'not_found')
  assert.equal(
    buildVerifyUrl(token),
    'https://idealroofingsystem.com/verify/abcdef0123456789abcdef0123456789/'
  )
})

test('formatVoidedDate converts D1 UTC timestamps to Lagos dates', () => {
  assert.equal(formatVoidedDate('2026-12-23 08:30:00'), '23/12/2026')
  assert.equal(formatVoidedDate('2026-12-23 23:30:00'), '24/12/2026')
  assert.equal(formatVoidedDate(null), '')
})
