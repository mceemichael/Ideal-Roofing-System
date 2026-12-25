import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, readdirSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import {
  BOOKKEEPING_CATEGORIES,
  BookkeepingInputError,
  bookkeepingCsv,
  bookkeepingWhere,
  canVoidBookkeeping,
  normalizeBookkeepingInput,
  type BookkeepingRow,
} from '../src/lib/staff/stock-in-bookkeeping.ts'
import { receiptDepositNote } from '../src/lib/staff/receipt-deposits.ts'

function dbFromBackup(): DatabaseSync {
  // Start from the migration files so the test is hermetic.
  const db = new DatabaseSync(':memory:')
  db.exec('PRAGMA foreign_keys = ON')
  for (const f of readdirSync('migrations').filter((f) => f.endsWith('.sql')).sort()) {
    db.exec(readFileSync('migrations/' + f, 'utf8'))
  }
  return db
}
const rows = <T,>(db: DatabaseSync, sql: string, ...args: unknown[]): T[] => db.prepare(sql).all(...(args as never[])) as T[]
const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(dir + '/' + d.name) : [dir + '/' + d.name]))

// ---------------------------------------------------------------- 1. mobile delete
test('PI builder: every line has a visible Remove button on mobile and desktop', () => {
  const src = readFileSync('src/components/staff/NewInvoiceTab.tsx', 'utf8')
  assert.match(src, /data-testid="pi-lines-mobile"/)
  assert.match(src, /className="sm:hidden space-y-3"/)
  assert.match(src, /className="hidden sm:block overflow-x-auto"/)
  assert.match(src, /✕ Remove/)
  // both layouts call the same removeLine helper
  assert.equal((src.match(/onClick=\{\(\) => removeLine\(line\.localId\)\}/g) || []).length, 2)
  // removing the last line resets to a fresh blank line
  assert.match(src, /function removeLine[\s\S]*if \(next\.length > 0\) return next[\s\S]*makeStandardLine/)
})

// ---------------------------------------------------------------- 2. receipt -> deposit
test('migration 0011 adds the receipt link columns on deposits', () => {
  const db = dbFromBackup()
  const cols = rows<{ name: string }>(db, 'PRAGMA table_info(deposits)').map((c) => c.name)
  assert.ok(cols.includes('receipt_id'))
  assert.ok(cols.includes('source'))
})

test('receipt deposit note names the receipt, status and method', () => {
  assert.equal(
    receiptDepositNote({ receipt_number: '10003', payment_status: 'PART PAID', payment_method: 'Bank Transfer (UBA)', payment_reference: 'Deposit for Milano' }),
    'From e-receipt #10003 (PART PAID, Bank Transfer (UBA)) - Deposit for Milano'
  )
})

test('receipt routes sync the linked PI deposit on create, void and restore', () => {
  const post = readFileSync('src/app/api/staff/receipts/route.ts', 'utf8')
  const voidRoute = readFileSync('src/app/api/staff/receipts/[id]/void/route.ts', 'utf8')
  assert.match(post, /syncDepositForReceipt\(auth\.db, id, auth\.user\.id\)/)
  assert.match(voidRoute, /syncDepositForReceipt\(auth\.db, existing\.id, auth\.user\.id\)/)
  const lib = readFileSync('src/lib/staff/receipt-deposits.ts', 'utf8')
  // one deposit per receipt, keyed by receipt_id (no double counting)
  assert.match(lib, /WHERE receipt_id = \? LIMIT 1/)
  // void removes only the mirrored deposit
  assert.match(lib, /DELETE FROM deposits WHERE id = \? AND receipt_id = \?/)
  // receipts issued from a deposit are not mirrored again
  assert.match(lib, /if \(r\.deposit_id\) return 'skipped'/)
})

test('deposit balance per PI = PI total - counted deposits (manual + non-voided receipts)', () => {
  const db = dbFromBackup()
  const uid = 'u-admin'
  db.prepare(`INSERT INTO users (id, username, display_name, role, password_hash, password_salt) VALUES (?, 'admin', 'Chibuzo', 'admin', 'x', 'y')`).run(uid)
  db.prepare(`INSERT INTO invoices (id, invoice_number, category_key, issue_date, customer_name, prepared_by, created_by_user_id, subtotal, total_cost)
              VALUES ('inv1', 38001, 'stone-coated', '2026-12-23', 'Client A', 'Chibuzo', ?, 1000000, 1000000)`).run(uid)
  const insR = db.prepare(`INSERT INTO receipts (id, receipt_number, receipt_date, pi_number, invoice_id, customer_name, description,
      total_order_amount, amount_paid_now, total_paid_to_date, balance_remaining, amount_in_words, payment_method, payment_status,
      received_by, verify_token, created_by_user_id, created_by_username)
    VALUES (?, ?, '2026-12-23', '38001', 'inv1', 'Client A', 'x', 1000000, ?, ?, ?, 'w', 'Cash', ?, 'Chibuzo', ?, ?, 'admin')`)
  insR.run('r1', '10001', 400000, 400000, 600000, 'PART PAID', 'tok1', uid)
  insR.run('r2', '10002', 600000, 1000000, 0, 'PAID', 'tok2', uid)
  const insD = db.prepare(`INSERT INTO deposits (id, deposit_date, client_name, invoice_id, invoice_number_text, total_cost, amount_paid,
      balance_amount, created_by_user_id, receipt_id, source) VALUES (?, '2026-12-23', 'Client A', 'inv1', '38001', 1000000, ?, 0, ?, ?, 'receipt')`)
  insD.run('d1', 400000, uid, 'r1')
  insD.run('d2', 600000, uid, 'r2')
  // receipt_id is unique -> a receipt can only be mirrored once
  assert.throws(() => insD.run('d3', 600000, uid, 'r2'))
  const recalc = () =>
    db.exec(`UPDATE deposits SET balance_amount = MAX(0, total_cost - COALESCE((SELECT SUM(d2.amount_paid) FROM deposits d2
      WHERE d2.invoice_id = deposits.invoice_id AND (d2.receipt_id IS NULL OR EXISTS (SELECT 1 FROM receipts rx WHERE rx.id = d2.receipt_id AND rx.is_voided = 0))), 0))
      WHERE invoice_id = 'inv1'`)
  recalc()
  assert.deepEqual(rows<{ balance_amount: number }>(db, `SELECT balance_amount FROM deposits WHERE invoice_id = 'inv1'`).map((d) => d.balance_amount), [0, 0])
  db.exec(`UPDATE receipts SET is_voided = 1 WHERE id = 'r2'`)
  db.exec(`DELETE FROM deposits WHERE receipt_id = 'r2'`)
  recalc()
  assert.deepEqual(rows<{ amount_paid: number; balance_amount: number }>(db, `SELECT amount_paid, balance_amount FROM deposits WHERE invoice_id = 'inv1'`).map((d) => ({ ...d })), [
    { amount_paid: 400000, balance_amount: 600000 },
  ])
})

// ---------------------------------------------------------------- 3. staff stock-in bookkeeping
test('bookkeeping input validation', () => {
  const v = normalizeBookkeepingInput(
    { entryDate: '2026-12-23', category: 'stone coated', itemName: ' Milano ', colour: 'Black', gaugeOrSize: '0.55mm', quantity: '1,200', unit: 'sqm' },
    '2026-12-24'
  )
  assert.deepEqual(v, {
    entry_date: '2026-12-23', category: 'Stone-Coated', item_name: 'Milano', colour: 'Black', gauge_or_size: '0.55mm',
    quantity: 1200, unit: 'sqm', supplier: null, notes: null,
  })
  assert.equal(normalizeBookkeepingInput({ category: 'Alu Zinc', item_name: 'Alu Zinc', quantity: 3 }, '2026-12-24').entry_date, '2026-12-24')
  assert.throws(() => normalizeBookkeepingInput({ category: 'Tiles', item_name: 'x', quantity: 1 }, '2026-12-24'), BookkeepingInputError)
  assert.throws(() => normalizeBookkeepingInput({ category: 'Gutter', item_name: '', quantity: 1 }, '2026-12-24'), BookkeepingInputError)
  assert.throws(() => normalizeBookkeepingInput({ category: 'Gutter', item_name: 'Pipe', quantity: 0 }, '2026-12-24'), BookkeepingInputError)
  assert.deepEqual([...BOOKKEEPING_CATEGORIES], ['Stone-Coated', 'Gutter', 'Alu Zinc', 'Aluminium', 'Roof Paint', 'Other'])
  assert.equal(canVoidBookkeeping('admin'), true)
  assert.equal(canVoidBookkeeping('staff'), false)
  const w = bookkeepingWhere({ category: 'Gutter', from: '2026-12-01', includeVoided: false })
  assert.equal(w.where, 'WHERE is_voided = 0 AND category = ? AND entry_date >= ?')
  assert.deepEqual(w.bindings, ['Gutter', '2026-12-01'])
})

test('bookkeeping CSV has no cost or stock columns', () => {
  const csv = bookkeepingCsv([{ item_name: 'Milano, Black', quantity: 5 } as unknown as BookkeepingRow])
  assert.match(csv.split('\r\n')[0], /^Date,Category,Item,Colour,Gauge \/ Size,Quantity,Unit,Supplier,Notes,Entered by,Voided,Void reason$/)
  assert.match(csv, /"Milano, Black"/)
  assert.doesNotMatch(csv, /cost|balance|inventory/i)
})

test('bookkeeping is isolated from the Admin Stock Book and open to all staff; void/export admin-only', () => {
  const db = dbFromBackup()
  db.prepare(`INSERT INTO staff_stock_in_bookkeeping (id, entry_date, category, item_name, quantity, created_by_username)
              VALUES ('b1', '2026-12-23', 'Stone-Coated', 'Milano', 10, 'folake')`).run()
  assert.throws(() => db.prepare(`INSERT INTO staff_stock_in_bookkeeping (id, entry_date, category, item_name, quantity, created_by_username)
              VALUES ('b2', '2026-12-23', 'Tiles', 'x', 1, 'folake')`).run())
  const files = walk('src/app/api/staff/stock-in-bookkeeping').concat(['src/lib/staff/stock-in-bookkeeping.ts', 'src/components/staff/StockInBookkeepingApp.tsx', 'src/app/(staff)/staff/stock-in/page.tsx'])
  for (const f of files) {
    assert.doesNotMatch(readFileSync(f, 'utf8'), /stone_inventory|gutter_inventory|aluzinc_inventory|stone_stock_in|gutter_stock_in|aluzinc_stock_in|stock_audit_log|stock_ledger_sales/,
      f)
  }
  const list = readFileSync('src/app/api/staff/stock-in-bookkeeping/route.ts', 'utf8')
  assert.equal((list.match(/requireStaffAuth\(\)/g) || []).length, 2)
  assert.doesNotMatch(list, /requireAdminAuth/)
  assert.match(readFileSync('src/app/api/staff/stock-in-bookkeeping/[id]/void/route.ts', 'utf8'), /requireAdminAuth\(\)/)
  assert.match(readFileSync('src/app/api/staff/stock-in-bookkeeping/export/route.ts', 'utf8'), /requireAdminAuth\(\)/)
  // Admin Stock Book stays admin-only
  for (const f of walk('src/app/api/staff/stock').filter((f) => f.endsWith('route.ts'))) {
    assert.match(readFileSync(f, 'utf8'), /requireAdminAuth\(\)/, f)
  }
  assert.match(readFileSync('src/app/(staff)/staff/stock/page.tsx', 'utf8'), /user\.role !== 'admin'/)
  // Nav link for all users on each portal page
  for (const f of ['StaffPortalApp', 'SalesApp', 'ReceiptsApp', 'StockApp']) {
    assert.match(readFileSync(`src/components/staff/${f}.tsx`, 'utf8'), /\/staff\/stock-in\//, f)
  }
  assert.match(readFileSync('src/components/staff/StockInBookkeepingApp.tsx', 'utf8'), /do not change the Admin Stock Book/)
})

// ---------------------------------------------------------------- 4. Gerard / stone-coated list
test('stone-coated list contains every stock-book stone item at the stock selling price', () => {
  const db = dbFromBackup()
  const items = rows<{ name: string; unit: string; unit_price: number }>(db, "SELECT name, unit, unit_price FROM price_items WHERE category_key = 'stone-coated' AND active = 1")
  const expected: Array<[string, string, number]> = [
    ['Roman 0.55mm - Black', 'sqm', 5400],
    ['Shingle 0.55mm - Wine with Black Patch', 'sqm', 5200],
    ['Milano 0.55mm - Wine with Black Patch', 'sqm', 5200],
    ['Shingle 0.55mm - Black', 'sqm', 5200],
    ['Romania 0.55mm - Black', 'sqm', 5800],
    ['Wood Shake 0.55mm - Black', 'sqm', 5400],
    ['Classic 0.55mm - Black', 'sqm', 5200],
    ['Classic 0.65mm - Black', 'sqm', 6500],
    ['Milano 0.50mm - Black', 'sqm', 4800],
    ['Milano 0.55mm - Black', 'sqm', 5200],
    ['Bond 0.55mm - Black', 'sqm', 5200],
    ['Bond 0.55mm - Coffee Black', 'sqm', 5300],
    ['Milano 0.55mm - Wine with Black Dot', 'sqm', 5200],
    ['Milano 0.55mm - Coffee Black', 'sqm', 5200],
    ['Milano 0.55mm - Wine', 'sqm', 5200],
    ['Bond 0.55mm - Wine', 'sqm', 5200],
    ['Bond 0.50mm - Black', 'sqm', 4600],
    ['Gerard Flatsheet 0.55mm - Wine with Black Patch', 'pcs', 4600],
    ['Gerard Flatsheet 0.55mm - Coffee Black', 'pcs', 4600],
    ['Shingle 0.55mm - White and Black', 'sqm', 5200],
    ['Gerard Flatsheet 0.50mm - Black', 'pcs', 4300],
    ['Gerard Ridge 0.55mm - Wine with Black Patch', 'pcs', 2800],
  ]
  for (const [name, unit, price] of expected) {
    const hit = items.find((i) => i.name === name)
    assert.ok(hit, name)
    assert.equal(hit!.unit, unit, name)
    assert.equal(hit!.unit_price, price, name)
  }
  // existing items kept unchanged
  assert.equal(items.find((i) => i.name === 'Stonetile Bond 0.55mm')!.unit_price, 5000)
  assert.equal(items.find((i) => i.name === 'Gerard Flatsheet')!.unit_price, 4700)
  // names carry no prices
  for (const i of items) assert.doesNotMatch(i.name, /₦|\d,\d{3}/)
})

test('PI builder dropdown hides prices on stone-coated (Gerard) items but still auto-fills the unit price', () => {
  const src = readFileSync('src/components/staff/NewInvoiceTab.tsx', 'utf8')
  assert.doesNotMatch(src, /^\s*\{p\.name\} — \{formatNaira\(p\.unit_price\)\}\/\{p\.unit\}\s*$/m)
  assert.equal((src.match(/categoryKey === 'stone-coated' \? `\$\{p\.name\} \(\$\{p\.unit\}\)`/g) || []).length, 2)
  assert.match(src, /unitPrice: String\(found\.unit_price\)/)
})

// ---------------------------------------------------------------- 5. 4L roof paint
test('4L roof paint is on the roof paint price list at the confirmed ₦40,000', () => {
  const db = dbFromBackup()
  const items = rows<{ id: string; name: string; unit_price: number }>(db, "SELECT id, name, unit_price FROM price_items WHERE category_key = 'roof-paint' ORDER BY sort_order")
  assert.deepEqual(items.map((i) => [i.name, i.unit_price]), [['20L Paint', 195000], ['4L Paint', 40000], ['4L Thinner', 33000]])
})
