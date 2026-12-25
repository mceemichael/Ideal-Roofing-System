import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import {
  SalesRuleError,
  buildPiLineKey,
  findBatchDuplicate,
  findMatchingPendingDeposit,
  hasActiveDepositDuplicate,
  hasActiveSaleDuplicate,
  normalizeLineItemKey,
  normalizePiKey,
  validateSuppliedAndSource,
  type PiLineCandidate,
} from '../src/lib/staff/sales-supplied-dedupe.ts'
import { isSuppliedSale, computeStoneInventory, type StoneInventoryRow, type StockSaleRow } from '../src/lib/staff/stock.ts'

test('validateSuppliedAndSource rejects missing supplied with ERR_SUPPLIED_REQUIRED', () => {
  for (const blank of [undefined, null, '', '   ', 'maybe']) {
    assert.throws(
      () => validateSuppliedAndSource(blank, 'From store'),
      (err: unknown) =>
        err instanceof SalesRuleError &&
        err.code === 'ERR_SUPPLIED_REQUIRED' &&
        err.status === 400 &&
        err.message.includes('ERR_SUPPLIED_REQUIRED')
    )
  }
})

test('validateSuppliedAndSource rejects supplied=Yes with blank/invalid source with ERR_SOURCE_REQUIRED', () => {
  for (const badSource of [undefined, null, '', '   ', 'Warehouse', 'Supplier']) {
    assert.throws(
      () => validateSuppliedAndSource('Yes', badSource),
      (err: unknown) =>
        err instanceof SalesRuleError &&
        err.code === 'ERR_SOURCE_REQUIRED' &&
        err.status === 400 &&
        err.message.includes('ERR_SOURCE_REQUIRED')
    )
  }
})

test('validateSuppliedAndSource accepts supplied=Yes with From store or Bought in (case-insensitive)', () => {
  assert.deepEqual(validateSuppliedAndSource('Yes', 'From store'), { supplied: 'Yes', source: 'From store' })
  assert.deepEqual(validateSuppliedAndSource('yes', 'from store'), { supplied: 'Yes', source: 'From store' })
  assert.deepEqual(validateSuppliedAndSource('Yes', 'Bought in'), { supplied: 'Yes', source: 'Bought in' })
  assert.deepEqual(validateSuppliedAndSource('YES', '  bought   in '), { supplied: 'Yes', source: 'Bought in' })
})

test('validateSuppliedAndSource accepts supplied=No and routes to deposit-only (source=null)', () => {
  assert.deepEqual(validateSuppliedAndSource('No', ''), { supplied: 'No', source: null })
  assert.deepEqual(validateSuppliedAndSource('no', 'From store'), { supplied: 'No', source: null })
  assert.deepEqual(validateSuppliedAndSource(false, undefined), { supplied: 'No', source: null })
})

test('unsupplied sales (supplied=No) never deduct warehouse stock', () => {
  assert.equal(isSuppliedSale('Yes'), true)
  assert.equal(isSuppliedSale(null), true)
  assert.equal(isSuppliedSale(undefined), true)
  assert.equal(isSuppliedSale('No'), false)

  const inv: StoneInventoryRow[] = [
    {
      id: 'st-1',
      sku: 'ST-01',
      product: 'Milano',
      colour: 'Black',
      grade: '0.55mm',
      unit: 'pcs',
      opening_qty: 100,
      reorder_level: 10,
      cost_price: 4000,
      selling_price: 5200,
      count_date: '2026-12-01',
      notes: null,
    },
  ]
  const sales: StockSaleRow[] = [
    {
      id: 's-yes',
      category: 'stone',
      sale_date: '2026-12-25',
      product_or_item: 'Milano',
      colour: 'Black',
      grade: '0.55mm',
      source: 'From store',
      supplied: 'Yes',
      qty: 20,
      is_voided: 0,
      origin: 'portal',
    },
    {
      id: 's-no',
      category: 'stone',
      sale_date: '2026-12-25',
      product_or_item: 'Milano',
      colour: 'Black',
      grade: '0.55mm',
      source: 'From store',
      supplied: 'No',
      qty: 50,
      is_voided: 0,
      origin: 'portal',
    },
  ]
  const lines = computeStoneInventory(inv, [], sales)
  assert.equal(lines[0].sold, 20)
  assert.equal(lines[0].current, 80)
})

test('PI and line-item normalization handles #, case, whitespace and N/A', () => {
  assert.equal(normalizePiKey('#38003'), '38003')
  assert.equal(normalizePiKey('  #38003  '), '38003')
  assert.equal(normalizePiKey('N/A'), '')
  assert.equal(normalizePiKey(''), '')
  assert.equal(normalizeLineItemKey('  Milano ', 'BLACK', ' 0.55mm '), 'milano|black|0.55mm')
  assert.equal(buildPiLineKey('38003', 'Milano', 'Black', '0.55mm'), '38003::milano|black|0.55mm')
  assert.equal(buildPiLineKey('', 'Milano', 'Black', '0.55mm'), null)
})

test('duplicate detection within submitted batch catches same PI + line item', () => {
  const dup = findBatchDuplicate([
    { pi_number: '38003', product_or_item: 'Milano', colour: 'Black', grade: '0.55mm', supplied: 'Yes' },
    { pi_number: '#38003', product_or_item: ' milano ', colour: 'black', grade: '0.55MM', supplied: 'Yes' },
  ])
  assert.ok(dup)
  assert.equal(dup.index, 1)
  assert.equal(dup.error.code, 'ERR_DUPLICATE_SALE_LINE')
  assert.equal(dup.error.status, 409)

  // Distinct colour on the same PI is allowed
  const ok = findBatchDuplicate([
    { pi_number: '38003', product_or_item: 'Milano', colour: 'Black', grade: '0.55mm', supplied: 'Yes' },
    { pi_number: '38003', product_or_item: 'Milano', colour: 'Wine', grade: '0.55mm', supplied: 'Yes' },
  ])
  assert.equal(ok, null)

  // Duplicate unsupplied lines in same batch return ERR_DUPLICATE_DEPOSIT_LINE
  const dupDep = findBatchDuplicate([
    { pi_number: '38010', product_or_item: 'Bond', colour: 'Black', grade: '0.55mm', supplied: 'No' },
    { pi_number: '38010', product_or_item: 'Bond', colour: 'Black', grade: '0.55mm', supplied: 'No' },
  ])
  assert.ok(dupDep)
  assert.equal(dupDep.error.code, 'ERR_DUPLICATE_DEPOSIT_LINE')
})

test('hasActiveSaleDuplicate blocks active duplicates, ignores voided rows, and allows distinct colour/grade', () => {
  const existing: PiLineCandidate[] = [
    { id: 's1', pi_number: '38003', product_or_item: 'Milano', colour: 'Black', grade: '0.55mm', is_voided: 0 },
    { id: 's2', pi_number: '38003', product_or_item: 'Flatsheet', colour: 'Black', grade: '0.55mm', is_voided: 1 },
  ]
  // Exact active duplicate -> blocked
  assert.equal(
    hasActiveSaleDuplicate({ pi_number: '#38003', product_or_item: 'milano', colour: 'BLACK', grade: '0.55mm' }, existing),
    true
  )
  // Same row excluded (on PATCH edit) -> allowed
  assert.equal(
    hasActiveSaleDuplicate({ pi_number: '38003', product_or_item: 'Milano', colour: 'Black', grade: '0.55mm' }, existing, 's1'),
    false
  )
  // Voided row -> does NOT block re-entry
  assert.equal(
    hasActiveSaleDuplicate({ pi_number: '38003', product_or_item: 'Flatsheet', colour: 'Black', grade: '0.55mm' }, existing),
    false
  )
  // Different colour or grade on same PI -> allowed
  assert.equal(
    hasActiveSaleDuplicate({ pi_number: '38003', product_or_item: 'Milano', colour: 'Wine', grade: '0.55mm' }, existing),
    false
  )
  assert.equal(
    hasActiveSaleDuplicate({ pi_number: '38003', product_or_item: 'Milano', colour: 'Black', grade: '0.50mm' }, existing),
    false
  )
})

test('hasActiveDepositDuplicate blocks duplicate line-item deposits while ignoring e-receipt mirrors', () => {
  const existingDeposits: PiLineCandidate[] = [
    // Mirrored e-receipt row (PI-level payment, not a line-item deposit)
    { id: 'rcpt-1', invoice_number_text: '38003', product_or_item: null, source: 'receipt', supply_status: 'Pending' },
    // Pending unsupplied sale deposit
    { id: 'dep-1', invoice_number_text: '38011', product_or_item: 'Bond', colour: 'Black', grade: '0.55mm', source: 'sale_pending_supply', supply_status: 'Pending' },
  ]
  assert.equal(
    hasActiveDepositDuplicate({ pi_number: '38011', product_or_item: 'Bond', colour: 'Black', grade: '0.55mm' }, existingDeposits),
    true
  )
  assert.equal(
    hasActiveDepositDuplicate({ pi_number: '38011', product_or_item: 'Bond', colour: 'Wine', grade: '0.55mm' }, existingDeposits),
    false
  )
  // Same deposit excluded during PATCH -> allowed
  assert.equal(
    hasActiveDepositDuplicate({ pi_number: '38011', product_or_item: 'Bond', colour: 'Black', grade: '0.55mm' }, existingDeposits, 'dep-1'),
    false
  )
})

test('findMatchingPendingDeposit links a newly supplied sale to its pending deposit', () => {
  const deps = [
    { id: 'dep-1', invoice_number_text: '38012', product_or_item: 'Milano', colour: 'Black', grade: '0.55mm', source: 'sale_pending_supply', supply_status: 'Pending' },
    { id: 'dep-2', invoice_number_text: '38012', product_or_item: 'Milano', colour: 'Black', grade: '0.55mm', source: 'sale_pending_supply', supply_status: 'Supplied' },
  ]
  const match = findMatchingPendingDeposit(
    { pi_number: '38012', product_or_item: 'Milano', colour: 'Black', grade: '0.55mm' },
    deps
  )
  assert.equal(match?.id, 'dep-1')

  // Preferred deposit ID takes priority if still Pending
  const byId = findMatchingPendingDeposit(
    { pi_number: '99999', product_or_item: 'Other', colour: '', grade: '' },
    deps,
    'dep-1'
  )
  assert.equal(byId?.id, 'dep-1')

  // Already Supplied deposit is not matched again
  const alreadySupplied = findMatchingPendingDeposit(
    { pi_number: '38012', product_or_item: 'Milano', colour: 'Black', grade: '0.55mm' },
    [deps[1]],
    'dep-2'
  )
  assert.equal(alreadySupplied, null)
})

test('API routes wire error codes and deposit linkage properly', () => {
  const salesRoute = readFileSync('src/app/api/staff/sales/route.ts', 'utf8')
  assert.match(salesRoute, /validateSuppliedAndSource/)
  assert.match(salesRoute, /hasActiveSaleDuplicate/)
  assert.match(salesRoute, /hasActiveDepositDuplicate/)
  assert.match(salesRoute, /sale_pending_supply/)
  assert.match(salesRoute, /supply_status = 'Supplied'/)

  const voidRoute = readFileSync('src/app/api/staff/sales/[id]/void/route.ts', 'utf8')
  assert.match(voidRoute, /hasActiveSaleDuplicate/)

  const depositsRoute = readFileSync('src/app/api/staff/deposits/route.ts', 'utf8')
  assert.match(depositsRoute, /hasActiveSaleDuplicate/)
  assert.match(depositsRoute, /hasActiveDepositDuplicate/)
})
