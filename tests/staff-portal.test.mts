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
