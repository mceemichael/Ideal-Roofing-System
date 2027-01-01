import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, readdirSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import {
  AllocationInputError,
  allocatedReceiptsForInvoice,
  autoSplitAllocations,
  combinedPiNumbers,
  displayPiNumbers,
  invoicePaidSummary,
  loadReceiptAllocations,
  parseAllocationsInput,
  unallocatedAmount,
  validateMultiAllocations,
} from '../src/lib/staff/receipt-allocations.ts'
import { syncDepositForReceipt } from '../src/lib/staff/receipt-deposits.ts'

function freshDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:')
  for (const f of readdirSync('migrations').filter((f) => f.endsWith('.sql')).sort()) {
    db.exec(readFileSync('migrations/' + f, 'utf8'))
  }
  db.exec('PRAGMA foreign_keys = ON')
  return db
}

/** Minimal D1Database shim over node:sqlite so the real sync code runs unchanged. */
function d1(db: DatabaseSync): D1Database {
  const mk = (sql: string, args: unknown[] = []) => ({
    bind: (...a: unknown[]) => mk(sql, a),
    first: async () => db.prepare(sql).get(...(args as never[])) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...(args as never[])), success: true, meta: {} }),
    run: async () => {
      const r = db.prepare(sql).run(...(args as never[]))
      return { success: true, meta: { changes: Number(r.changes) } }
    },
  })
  return {
    prepare: (sql: string) => mk(sql),
    batch: async (stmts: Array<{ run: () => Promise<unknown> }>) => Promise.all(stmts.map((s) => s.run())),
  } as unknown as D1Database
}

const rows = <T,>(db: DatabaseSync, sql: string, ...args: unknown[]): T[] =>
  (db.prepare(sql).all(...(args as never[])) as T[]).map((r) => ({ ...r }))

const UID = 'u-admin'
function seed(db: DatabaseSync) {
  db.prepare("INSERT INTO users (id, username, display_name, role, password_hash, password_salt) VALUES (?, 'admin', 'Chibuzo', 'admin', 'x', 'y')").run(UID)
  const inv = db.prepare("INSERT INTO invoices (id, invoice_number, category_key, issue_date, customer_name, prepared_by, created_by_user_id, subtotal, total_cost, status) VALUES (?, ?, ?, '2026-12-23', ?, 'Chibuzo', ?, ?, ?, ?)")
  inv.run('inv-roof', 38003, 'stone-coated', 'Ms Modupe', UID, 2479800, 2479800, 'active')
  inv.run('inv-wc', 67933, 'water-collector', 'Ms Modupe', UID, 372500, 372500, 'active')
  inv.run('inv-void', 38002, 'stone-coated', 'Ms Modupe', UID, 100000, 100000, 'void')
  inv.run('inv-single', 38001, 'stone-coated', 'Client A', UID, 1000000, 1000000, 'active')
}

function insertReceipt(
  db: DatabaseSync,
  r: { id: string; no: string; pi: string | null; invoice: string | null; paid: number; total?: number }
) {
  db.prepare("INSERT INTO receipts (id, receipt_number, receipt_date, pi_number, invoice_id, customer_name, description, total_order_amount, amount_paid_now, total_paid_to_date, balance_remaining, amount_in_words, payment_method, payment_status, received_by, verify_token, created_by_user_id, created_by_username) VALUES (?, ?, '2026-12-23', ?, ?, 'Ms Modupe', 'x', ?, ?, ?, 0, 'w', 'Bank Transfer (UBA)', 'PART PAID', 'Chibuzo', ?, ?, 'admin')").run(
    r.id, r.no, r.pi, r.invoice, r.total ?? r.paid, r.paid, r.paid, 'tok-' + r.id, UID
  )
}

function insertAlloc(db: DatabaseSync, receiptId: string, invoiceId: string, pi: string, cat: string, total: number, prev: number, applied: number, order: number) {
  db.prepare('INSERT INTO receipt_allocations (id, receipt_id, invoice_id, pi_number, category_name, pi_total, previously_paid, amount_applied, balance_after, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
    'a-' + receiptId + '-' + invoiceId, receiptId, invoiceId, pi, cat, total, prev, applied, Math.max(0, total - prev - applied), order
  )
}

const depositsOf = (db: DatabaseSync, invoiceId: string) =>
  rows<{ amount_paid: number; balance_amount: number; receipt_id: string | null; source: string }>(
    db, 'SELECT amount_paid, balance_amount, receipt_id, source FROM deposits WHERE invoice_id = ? ORDER BY amount_paid', invoiceId
  )

// ---------------------------------------------------------------- validation / auto-split
test('parseAllocationsInput: accepts camelCase and snake_case, strips naira formatting', () => {
  assert.equal(parseAllocationsInput(undefined), null)
  assert.equal(parseAllocationsInput([]), null)
  assert.deepEqual(
    parseAllocationsInput([
      { invoiceId: 'a', amountApplied: '2,000,000' },
      { invoice_id: 'b', amount_applied: 372500 },
    ]),
    [
      { invoiceId: 'a', amountApplied: 2000000 },
      { invoiceId: 'b', amountApplied: 372500 },
    ]
  )
  assert.throws(() => parseAllocationsInput('x'), AllocationInputError)
  assert.throws(() => parseAllocationsInput([{ amountApplied: 5 }]), AllocationInputError)
})

test('validateMultiAllocations: sum check with 0.01 tolerance', () => {
  validateMultiAllocations([{ invoiceId: 'a', amountApplied: 2000000 }, { invoiceId: 'b', amountApplied: 372500 }], 2372500)
  validateMultiAllocations([{ invoiceId: 'a', amountApplied: 100 }, { invoiceId: 'b', amountApplied: 50 }], 150.01)
  assert.throws(() => validateMultiAllocations([{ invoiceId: 'a', amountApplied: 100 }, { invoiceId: 'b', amountApplied: 50 }], 200), /add up to the amount paid/)
  assert.throws(() => validateMultiAllocations([{ invoiceId: 'a', amountApplied: 100 }, { invoiceId: 'b', amountApplied: 50 }], 149.98), AllocationInputError)
})

test('validateMultiAllocations: duplicate PI, non-positive amounts, fewer than 2 PIs', () => {
  assert.throws(() => validateMultiAllocations([{ invoiceId: 'a', amountApplied: 50 }, { invoiceId: 'a', amountApplied: 50 }], 100), /more than once/)
  assert.throws(() => validateMultiAllocations([{ invoiceId: 'a', amountApplied: 100 }, { invoiceId: 'b', amountApplied: 0 }], 100), /greater than zero/)
  assert.throws(() => validateMultiAllocations([{ invoiceId: 'a', amountApplied: 150 }, { invoiceId: 'b', amountApplied: -50 }], 100), /greater than zero/)
  assert.throws(() => validateMultiAllocations([{ invoiceId: 'a', amountApplied: NaN }, { invoiceId: 'b', amountApplied: 5 }], 5), /greater than zero/)
  assert.throws(() => validateMultiAllocations([{ invoiceId: 'a', amountApplied: 5 }], 5), /at least two/)
})

test('autoSplitAllocations: fills PIs in order up to each remaining balance', () => {
  assert.deepEqual(autoSplitAllocations(2372500, [2479800, 372500]), [2372500, 0])
  assert.deepEqual(autoSplitAllocations(2600000, [2479800, 372500]), [2479800, 120200])
  assert.deepEqual(autoSplitAllocations(2852300, [2479800, 372500]), [2479800, 372500])
  assert.deepEqual(autoSplitAllocations(3000000, [2479800, 372500]), [2479800, 520200])
  assert.deepEqual(autoSplitAllocations(50000, [0, 372500]), [0, 50000])
  assert.deepEqual(autoSplitAllocations(100, [30, 30, 30]), [30, 30, 40])
  assert.equal(unallocatedAmount(100, [60, 30]), 10)
  assert.equal(unallocatedAmount(100, [60, 50]), -10)
})

test('PI number formatting for combined receipts', () => {
  assert.equal(combinedPiNumbers(['38003', '67933']), '38003, 67933')
  assert.equal(displayPiNumbers('38003, 67933'), '#38003, #67933')
  assert.equal(displayPiNumbers('38001'), '#38001')
  assert.equal(displayPiNumbers(null), '')
})

// ---------------------------------------------------------------- schema
test('migration 0012: one receipt can mirror one deposit per PI, but not twice on the same PI', () => {
  const db = freshDb()
  seed(db)
  const idx = rows<{ name: string }>(db, "SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'deposits'").map((r) => r.name)
  assert.ok(!idx.includes('idx_deposits_receipt_id'))
  assert.ok(idx.includes('idx_deposits_receipt_invoice'))
  insertReceipt(db, { id: 'rm', no: '10010', pi: '38003, 67933', invoice: null, paid: 300 })
  const ins = db.prepare("INSERT INTO deposits (id, deposit_date, client_name, invoice_id, invoice_number_text, total_cost, amount_paid, balance_amount, created_by_user_id, receipt_id, source) VALUES (?, '2026-12-23', 'Ms Modupe', ?, ?, 1, 1, 0, ?, 'rm', 'receipt')")
  ins.run('d1', 'inv-roof', '38003', UID)
  ins.run('d2', 'inv-wc', '67933', UID)
  assert.throws(() => ins.run('d3', 'inv-wc', '67933', UID))
  insertAlloc(db, 'rm', 'inv-wc', '67933', 'Water Collector', 1, 0, 1, 0)
  assert.throws(() => insertAlloc(db, 'rm', 'inv-wc', '67933', 'Water Collector', 1, 0, 1, 1))
})

// ---------------------------------------------------------------- create / void / restore
test('multi-PI receipt: mirrors one deposit per allocated PI and recalculates each PI balance', async () => {
  const db = freshDb()
  seed(db)
  const D = d1(db)
  insertReceipt(db, { id: 'r-prev', no: '10003', pi: '38003', invoice: 'inv-roof', paid: 2000000, total: 2479800 })
  assert.equal(await syncDepositForReceipt(D, 'r-prev', UID), 'created')

  insertReceipt(db, { id: 'rm', no: '10005', pi: '38003, 67933', invoice: null, paid: 852300, total: 2852300 })
  insertAlloc(db, 'rm', 'inv-roof', '38003', 'Stone-coated', 2479800, 2000000, 479800, 0)
  insertAlloc(db, 'rm', 'inv-wc', '67933', 'Water Collector', 372500, 0, 372500, 1)
  assert.equal(await syncDepositForReceipt(D, 'rm', UID), 'multi-created')

  const roof = depositsOf(db, 'inv-roof')
  assert.deepEqual(roof.map((d) => d.amount_paid), [479800, 2000000])
  assert.ok(roof.every((d) => d.balance_amount === 0))
  const wc = depositsOf(db, 'inv-wc')
  assert.equal(wc.length, 1)
  assert.equal(wc[0].amount_paid, 372500)
  assert.equal(wc[0].balance_amount, 0)
  assert.equal(wc[0].receipt_id, 'rm')
  assert.equal(wc[0].source, 'receipt')
  const note = rows<{ notes: string }>(db, "SELECT notes FROM deposits WHERE receipt_id = 'rm'")[0].notes
  assert.match(note, /combined payment for PI #38003, #67933/)

  assert.equal(await syncDepositForReceipt(D, 'rm', UID), 'multi-exists')
  assert.equal(depositsOf(db, 'inv-roof').length, 2)

  // void: removes every mirrored row, restores each PI balance
  db.exec("UPDATE receipts SET is_voided = 1 WHERE id = 'rm'")
  assert.equal(await syncDepositForReceipt(D, 'rm', UID), 'multi-removed')
  assert.equal(rows(db, "SELECT id FROM deposits WHERE receipt_id = 'rm'").length, 0)
  assert.deepEqual(depositsOf(db, 'inv-roof').map((d) => [d.amount_paid, d.balance_amount]), [[2000000, 479800]])
  assert.equal(depositsOf(db, 'inv-wc').length, 0)
  assert.equal(await syncDepositForReceipt(D, 'rm', UID), 'skipped')

  // restore: brings both mirrored rows back
  db.exec("UPDATE receipts SET is_voided = 0 WHERE id = 'rm'")
  assert.equal(await syncDepositForReceipt(D, 'rm', UID), 'multi-created')
  assert.equal(rows(db, "SELECT id FROM deposits WHERE receipt_id = 'rm'").length, 2)
  assert.ok(depositsOf(db, 'inv-roof').every((d) => d.balance_amount === 0))
  assert.deepEqual(depositsOf(db, 'inv-wc').map((d) => d.balance_amount), [0])
  assert.equal((await loadReceiptAllocations(D, 'rm')).map((a) => a.pi_number).join(','), '38003,67933')
})

test('multi-PI receipt with a partial split leaves the right balance on each PI', async () => {
  const db = freshDb()
  seed(db)
  const D = d1(db)
  insertReceipt(db, { id: 'rm', no: '10005', pi: '38003, 67933', invoice: null, paid: 1000000 })
  insertAlloc(db, 'rm', 'inv-roof', '38003', 'Stone-coated', 2479800, 0, 800000, 0)
  insertAlloc(db, 'rm', 'inv-wc', '67933', 'Water Collector', 372500, 0, 200000, 1)
  await syncDepositForReceipt(D, 'rm', UID)
  assert.deepEqual(depositsOf(db, 'inv-roof').map((d) => d.balance_amount), [1679800])
  assert.deepEqual(depositsOf(db, 'inv-wc').map((d) => d.balance_amount), [172500])
})

// ---------------------------------------------------------------- previously paid / prefill
test('paid summary counts allocations without double counting mirrored deposits', async () => {
  const db = freshDb()
  seed(db)
  const D = d1(db)
  insertReceipt(db, { id: 'r-prev', no: '10003', pi: '38003', invoice: 'inv-roof', paid: 2000000 })
  await syncDepositForReceipt(D, 'r-prev', UID)
  insertReceipt(db, { id: 'rm', no: '10005', pi: '38003, 67933', invoice: null, paid: 679800 })
  insertAlloc(db, 'rm', 'inv-roof', '38003', 'Stone-coated', 2479800, 2000000, 479800, 0)
  insertAlloc(db, 'rm', 'inv-wc', '67933', 'Water Collector', 372500, 0, 200000, 1)
  await syncDepositForReceipt(D, 'rm', UID)

  const roof = await invoicePaidSummary(D, 'inv-roof')
  assert.deepEqual(roof, { depositsPaid: 2479800, unmirroredAllocated: 0, total: 2479800 })

  // mirrored row missing (e.g. sync failed): the allocation still counts, once
  db.exec("DELETE FROM deposits WHERE receipt_id = 'rm' AND invoice_id = 'inv-roof'")
  assert.deepEqual(await invoicePaidSummary(D, 'inv-roof'), { depositsPaid: 2000000, unmirroredAllocated: 479800, total: 2479800 })

  db.prepare("INSERT INTO deposits (id, deposit_date, client_name, invoice_id, invoice_number_text, total_cost, amount_paid, balance_amount, created_by_user_id) VALUES ('m1', '2026-12-23', 'Ms Modupe', 'inv-wc', '67933', 372500, 100000, 0, ?)").run(UID)
  assert.equal((await invoicePaidSummary(D, 'inv-wc')).total, 300000)

  // voided combined receipt is not counted
  db.exec("UPDATE receipts SET is_voided = 1 WHERE id = 'rm'")
  await syncDepositForReceipt(D, 'rm', UID)
  assert.equal((await invoicePaidSummary(D, 'inv-roof')).total, 2000000)
  assert.equal((await invoicePaidSummary(D, 'inv-wc')).total, 100000)
  assert.equal((await allocatedReceiptsForInvoice(D, 'inv-roof')).length, 0)
})

test('prefill lists combined receipts by the share applied to that PI only', async () => {
  const db = freshDb()
  seed(db)
  const D = d1(db)
  insertReceipt(db, { id: 'rm', no: '10005', pi: '38003, 67933', invoice: null, paid: 679800 })
  insertAlloc(db, 'rm', 'inv-roof', '38003', 'Stone-coated', 2479800, 0, 479800, 0)
  insertAlloc(db, 'rm', 'inv-wc', '67933', 'Water Collector', 372500, 0, 200000, 1)
  const roof = await allocatedReceiptsForInvoice(D, 'inv-roof')
  assert.deepEqual(roof.map((r) => [r.receipt_number, r.amount_paid_now]), [['10005', 479800]])
  const wc = await allocatedReceiptsForInvoice(D, 'inv-wc')
  assert.deepEqual(wc.map((r) => [r.receipt_number, r.amount_paid_now]), [['10005', 200000]])
  // legacy exact pi_number / invoice_id match does not pick up the combined receipt (no double count)
  assert.equal(rows(db, "SELECT id FROM receipts WHERE is_voided = 0 AND (pi_number = '38003' OR invoice_id = 'inv-roof')").length, 0)

  const prefill = readFileSync('src/app/api/staff/receipts/prefill/route.ts', 'utf8')
  assert.match(prefill, /allocatedReceiptsForInvoice\(db, invoice\.id\)/)
  assert.match(prefill, /!seen\.has\(a\.id\)/)
})

// ---------------------------------------------------------------- backward compatibility
test('single-PI receipts behave exactly as before', async () => {
  const db = freshDb()
  seed(db)
  const D = d1(db)
  insertReceipt(db, { id: 'r1', no: '10001', pi: '38001', invoice: 'inv-single', paid: 400000, total: 1000000 })
  assert.equal(await syncDepositForReceipt(D, 'r1', UID), 'created')
  assert.equal(await syncDepositForReceipt(D, 'r1', UID), 'exists')
  assert.deepEqual(depositsOf(db, 'inv-single').map((d) => [d.amount_paid, d.balance_amount]), [[400000, 600000]])
  db.exec("UPDATE receipts SET is_voided = 1 WHERE id = 'r1'")
  assert.equal(await syncDepositForReceipt(D, 'r1', UID), 'removed')
  assert.equal(depositsOf(db, 'inv-single').length, 0)
  db.exec("UPDATE receipts SET is_voided = 0 WHERE id = 'r1'")
  assert.equal(await syncDepositForReceipt(D, 'r1', UID), 'created')
  assert.equal(depositsOf(db, 'inv-single').length, 1)

  db.prepare("INSERT INTO deposits (id, deposit_date, client_name, invoice_id, invoice_number_text, total_cost, amount_paid, balance_amount, created_by_user_id) VALUES ('m1', '2026-12-23', 'Client A', 'inv-single', '38001', 1000000, 600000, 0, ?)").run(UID)
  insertReceipt(db, { id: 'r2', no: '10002', pi: '38001', invoice: 'inv-single', paid: 600000 })
  assert.equal(await syncDepositForReceipt(D, 'r2', UID), 'covered-by-manual-deposit')

  insertReceipt(db, { id: 'r3', no: '10003', pi: null, invoice: null, paid: 5000 })
  assert.equal(await syncDepositForReceipt(D, 'r3', UID), 'skipped')
})

// ---------------------------------------------------------------- wiring
test('API, print view, verification page and form are wired for multi-PI receipts', () => {
  const post = readFileSync('src/app/api/staff/receipts/route.ts', 'utf8')
  assert.match(post, /parseAllocationsInput\(body\.allocations\)/)
  assert.match(post, /validateMultiAllocations/)
  assert.match(post, /INSERT INTO receipt_allocations/)
  assert.match(post, /n\.invoice_id = null/)
  const print = readFileSync('src/components/staff/ReceiptPrintView.tsx', 'utf8')
  assert.match(print, /PAYMENT ALLOCATION BREAKDOWN/)
  assert.match(print, /multiPi &&/)
  const verify = readFileSync('src/app/(site)/verify/[token]/page.tsx', 'utf8')
  assert.match(verify, /Payment Allocation Breakdown/)
  const ui = readFileSync('src/components/staff/ReceiptsApp.tsx', 'utf8')
  assert.match(ui, /\+ Add another PI/)
  assert.match(ui, /Auto-split/)
  assert.match(ui, /left to allocate/)
  assert.match(ui, /sm:hidden space-y-2/)
})
