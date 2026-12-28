import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { receiptStampKeyForIssuer } from '../src/lib/staff/receipt-stamps.ts'
import { fullStaffName, STAFF_FULL_NAMES } from '../src/lib/staff/staff-names.ts'
import { normalizeReceiptInput, fullStaffNameForReceipt, ReceiptInputError } from '../src/lib/staff/receipts.ts'
import { getEnterNavigableFields, handleEnterMovesToNextField } from '../src/lib/staff/form-enter-nav.ts'

test('staff full names', () => {
  assert.equal(STAFF_FULL_NAMES.folake, 'Folake Shotayo')
  assert.equal(STAFF_FULL_NAMES.jennifer, 'Jennifer Ogbodo')
  assert.equal(STAFF_FULL_NAMES.admin, 'Michael Chibuzo')
  for (const fn of [fullStaffName, fullStaffNameForReceipt]) {
    assert.equal(fn('Folake'), 'Folake Shotayo')
    assert.equal(fn(' folake '), 'Folake Shotayo')
    assert.equal(fn('Jennifer'), 'Jennifer Ogbodo')
    assert.equal(fn('JENNIFER'), 'Jennifer Ogbodo')
    assert.equal(fn('Chibuzo'), 'Michael Chibuzo')
    assert.equal(fn('admin'), 'Michael Chibuzo')
    assert.equal(fn('Chibuzo (Admin)'), 'Michael Chibuzo')
    // Already-full names and other values are kept
    assert.equal(fn('Folake Shotayo'), 'Folake Shotayo')
    assert.equal(fn('Jennifer Ogbodo'), 'Jennifer Ogbodo')
    assert.equal(fn('Michael Chibuzo'), 'Michael Chibuzo')
    assert.equal(fn('Sheldon · Account Manager'), 'Sheldon · Account Manager')
    assert.equal(fn('Ideal Roofing System'), 'Ideal Roofing System')
    assert.equal(fn('Chibuzo Michael'), 'Chibuzo Michael')
    assert.equal(fn(''), '')
  }
})

test('receipt Issued By accepts receivedBy/received_by and issuedBy/issued_by, stores full names', () => {
  const base = {
    customerName: 'Mr Ade',
    description: 'Stone-coated roof',
    totalOrderAmount: 100000,
    amountPaidNow: 50000,
    paymentMethod: 'Cash',
  }
  const opts = { today: '2026-12-28', receivedBy: 'Folake' }
  assert.equal(normalizeReceiptInput({ ...base }, opts).received_by, 'Folake Shotayo')
  assert.equal(normalizeReceiptInput({ ...base, receivedBy: 'Jennifer' }, opts).received_by, 'Jennifer Ogbodo')
  assert.equal(normalizeReceiptInput({ ...base, received_by: 'Chibuzo' }, opts).received_by, 'Michael Chibuzo')
  assert.equal(normalizeReceiptInput({ ...base, issuedBy: 'Folake' }, opts).received_by, 'Folake Shotayo')
  assert.equal(normalizeReceiptInput({ ...base, issued_by: 'Jennifer Ogbodo' }, opts).received_by, 'Jennifer Ogbodo')
  assert.equal(
    normalizeReceiptInput({ ...base }, { today: '2026-12-28', receivedBy: 'Michael Chibuzo' }).received_by,
    'Michael Chibuzo'
  )
  assert.throws(
    () => normalizeReceiptInput({ ...base, receivedBy: '' }, { today: '2026-12-28', receivedBy: '' }),
    (err: unknown) => err instanceof ReceiptInputError && (err as Error).message === 'Issued by is required'
  )
})

test('receipt stamps match full names and legacy short names', () => {
  assert.equal(receiptStampKeyForIssuer(null, 'Folake Shotayo'), 'folake')
  assert.equal(receiptStampKeyForIssuer(null, 'Folake'), 'folake')
  assert.equal(receiptStampKeyForIssuer('folake', 'Folake Shotayo'), 'folake')
  assert.equal(receiptStampKeyForIssuer(null, 'Jennifer Ogbodo'), 'jennifer')
  assert.equal(receiptStampKeyForIssuer(null, 'Jennifer'), 'jennifer')
  assert.equal(receiptStampKeyForIssuer('jennifer', 'Jennifer Ogbodo'), 'jennifer')
  assert.equal(receiptStampKeyForIssuer(null, 'Michael Chibuzo'), 'admin')
  assert.equal(receiptStampKeyForIssuer(null, 'Chibuzo'), 'admin')
  assert.equal(receiptStampKeyForIssuer(null, 'Admin'), 'admin')
  assert.equal(receiptStampKeyForIssuer('admin', 'Michael Chibuzo'), 'admin')
  assert.equal(receiptStampKeyForIssuer(null, 'Ideal Roofing System'), 'blank')
  assert.equal(receiptStampKeyForIssuer('sheldon', 'Sheldon · Account Manager'), 'blank')
})

test('Issued By labels replaced Received By in receipt UI', () => {
  const app = readFileSync(new URL('../src/components/staff/ReceiptsApp.tsx', import.meta.url), 'utf8')
  const print = readFileSync(new URL('../src/components/staff/ReceiptPrintView.tsx', import.meta.url), 'utf8')
  assert.ok(app.includes("'Issued By'"))
  assert.ok(app.includes('Issued By *'))
  assert.ok(!app.includes('Received By'))
  assert.ok(print.includes('>Issued By</div>'))
  assert.ok(!print.includes('Received By'))
})

function setupForm() {
  const dom = new JSDOM(`<!doctype html><html><head><style>
    .hidden { display: none }
  </style></head><body>
  <form id="f">
    <select id="cat"><option>a</option></select>
    <input id="date" type="date" />
    <input id="name" type="text" />
    <input id="hid" type="hidden" />
    <input id="dis" disabled />
    <input id="neg" tabindex="-1" />
    <div class="hidden"><input id="mobileOnly" /></div>
    <button id="add" type="button">+ Add</button>
    <textarea id="notes"></textarea>
    <input id="qty" type="number" />
    <button id="save" type="submit">Save</button>
  </form></body></html>`)
  const doc = dom.window.document
  const form = doc.getElementById('f') as HTMLFormElement
  let submitted = 0
  form.addEventListener('submit', (e) => {
    e.preventDefault()
    submitted++
  })
  const press = (id: string, init: Record<string, unknown> = {}) => {
    const el = doc.getElementById(id) as HTMLElement
    el.focus()
    const ev = new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...init })
    let handled = false
    const listener = (e: KeyboardEvent) => {
      handled = handleEnterMovesToNextField(e as unknown as Parameters<typeof handleEnterMovesToNextField>[0])
    }
    form.addEventListener('keydown', listener as EventListener)
    el.dispatchEvent(ev)
    form.removeEventListener('keydown', listener as EventListener)
    return { handled, prevented: ev.defaultPrevented, active: (doc.activeElement as HTMLElement).id }
  }
  return { doc, form, press, submitted: () => submitted }
}

test('invoice form: navigable fields skip hidden, disabled, tabindex -1 and buttons', () => {
  const { form } = setupForm()
  assert.deepEqual(
    getEnterNavigableFields(form).map((el) => el.id),
    ['cat', 'date', 'name', 'notes', 'qty']
  )
})

test('invoice form: Enter moves to the next field and never submits', () => {
  const { press, submitted } = setupForm()
  assert.deepEqual(press('cat'), { handled: true, prevented: true, active: 'date' })
  assert.deepEqual(press('date'), { handled: true, prevented: true, active: 'name' })
  // skips hidden input, disabled, tabindex=-1, hidden mobile block and the + Add button
  assert.deepEqual(press('name'), { handled: true, prevented: true, active: 'notes' })
  // last field: stays put, still does not submit
  assert.deepEqual(press('qty'), { handled: true, prevented: true, active: 'qty' })
  assert.equal(submitted(), 0)
})

test('invoice form: Shift+Enter moves back; textarea and buttons keep default behaviour', () => {
  const { press } = setupForm()
  assert.deepEqual(press('name', { shiftKey: true }), { handled: true, prevented: true, active: 'date' })
  assert.deepEqual(press('notes'), { handled: false, prevented: false, active: 'notes' })
  assert.deepEqual(press('save'), { handled: false, prevented: false, active: 'save' })
  assert.deepEqual(press('add'), { handled: false, prevented: false, active: 'add' })
  assert.deepEqual(press('name', { key: 'a' }), { handled: false, prevented: false, active: 'name' })
})
