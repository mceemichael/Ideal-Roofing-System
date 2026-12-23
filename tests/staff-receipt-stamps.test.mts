import assert from 'node:assert/strict'
import test from 'node:test'
import {
  RECEIPT_STAMP_DATE_SLOT,
  RECEIPT_STAMP_KEYS,
  formatReceiptStampDate,
  getReceiptStampPng,
  isReceiptStampKey,
  receiptStampKeyForIssuer,
  shouldShowReceiptStamp,
} from '../src/lib/staff/receipt-stamps.ts'

test('stamp keys', () => {
  assert.deepEqual([...RECEIPT_STAMP_KEYS], ['admin', 'folake', 'jennifer', 'blank'])
  for (const k of RECEIPT_STAMP_KEYS) assert.equal(isReceiptStampKey(k), true)
  for (const k of ['', 'Admin', 'other', '../admin', 'paid']) assert.equal(isReceiptStampKey(k), false)
})

test('issuer username mapping (case-insensitive)', () => {
  assert.equal(receiptStampKeyForIssuer('admin'), 'admin')
  assert.equal(receiptStampKeyForIssuer('Admin'), 'admin')
  assert.equal(receiptStampKeyForIssuer('ADMIN'), 'admin')
  assert.equal(receiptStampKeyForIssuer('folake'), 'folake')
  assert.equal(receiptStampKeyForIssuer('Folake'), 'folake')
  assert.equal(receiptStampKeyForIssuer('jennifer'), 'jennifer')
  assert.equal(receiptStampKeyForIssuer('JENNIFER'), 'jennifer')
})

test('issuer display-name mapping', () => {
  assert.equal(receiptStampKeyForIssuer(null, 'Chibuzo'), 'admin')
  assert.equal(receiptStampKeyForIssuer(null, 'Folake'), 'folake')
  assert.equal(receiptStampKeyForIssuer(null, 'Jennifer'), 'jennifer')
  assert.equal(receiptStampKeyForIssuer('', '  jennifer '), 'jennifer')
  assert.equal(receiptStampKeyForIssuer('unknown', 'Folake O.'), 'folake')
})

test('username wins over the name on the receipt', () => {
  assert.equal(receiptStampKeyForIssuer('jennifer', 'Folake'), 'jennifer')
  assert.equal(receiptStampKeyForIssuer('admin', 'Jennifer'), 'admin')
})

test('unknown issuers get the blank stamp', () => {
  assert.equal(receiptStampKeyForIssuer('sodeeq', 'Sodeeq'), 'blank')
  assert.equal(receiptStampKeyForIssuer(null, null), 'blank')
  assert.equal(receiptStampKeyForIssuer(undefined, undefined), 'blank')
  assert.equal(receiptStampKeyForIssuer('', ''), 'blank')
  // substrings must not match
  assert.equal(receiptStampKeyForIssuer('localadmin'), 'blank')
  assert.equal(receiptStampKeyForIssuer('localfolake'), 'blank')
})

test('stamp only on active PAID / PART PAID receipts', () => {
  assert.equal(shouldShowReceiptStamp({ is_voided: 0, payment_status: 'PAID' }), true)
  assert.equal(shouldShowReceiptStamp({ is_voided: 0, payment_status: 'PART PAID' }), true)
  assert.equal(shouldShowReceiptStamp({ is_voided: 1, payment_status: 'PAID' }), false)
  assert.equal(shouldShowReceiptStamp({ is_voided: 1, payment_status: 'PART PAID' }), false)
})

test('stamp date format dd/mm/yyyy', () => {
  assert.equal(formatReceiptStampDate('2026-12-23'), '23/12/2026')
  assert.equal(formatReceiptStampDate('2026-01-05'), '05/01/2026')
  assert.equal(formatReceiptStampDate(''), '')
})

test('date slots are inside every stamp', () => {
  for (const k of RECEIPT_STAMP_KEYS) {
    const s = RECEIPT_STAMP_DATE_SLOT[k]
    assert.ok(s.cx - s.width / 2 > 35 && s.cx + s.width / 2 < 85, k)
    assert.ok(s.cy > 45 && s.cy < 60, k)
  }
})

test('bundled stamp images are valid PNGs', () => {
  for (const k of RECEIPT_STAMP_KEYS) {
    const png = getReceiptStampPng(k)
    assert.deepEqual([...png.slice(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], k)
    const w = (png[16] << 24) | (png[17] << 16) | (png[18] << 8) | png[19]
    assert.equal(w, 600, k)
  }
})
