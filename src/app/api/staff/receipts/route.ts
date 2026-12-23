import { NextRequest } from 'next/server'
import { requireStaffAuth, staffJson } from '@/lib/staff/auth'
import { todayIsoDate } from '@/lib/staff/constants'
import { generateVerifyToken } from '@/lib/staff/verify'
import { syncDepositForReceipt } from '@/lib/staff/receipt-deposits'
import {
  RECEIPT_PAYMENT_METHODS,
  ReceiptInputError,
  formatReceiptNumber,
  normalizeReceiptInput,
  receiptOut,
  summarizeReceipts,
  type ReceiptRow,
} from '@/lib/staff/receipts'

export const dynamic = 'force-dynamic'

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

export async function GET(req: NextRequest) {
  const auth = await requireStaffAuth()
  if (auth.errorResponse) return auth.errorResponse

  const sp = req.nextUrl.searchParams
  const q = (sp.get('q') || '').trim()
  const status = (sp.get('status') || '').trim().toUpperCase().replace(/_/g, ' ')
  const from = (sp.get('from') || '').trim()
  const to = (sp.get('to') || '').trim()
  const includeVoided = sp.get('includeVoided') === '1' || sp.get('includeVoided') === 'true'

  const conditions: string[] = []
  const bindings: (string | number)[] = []

  if (status === 'VOIDED') {
    conditions.push('is_voided = 1')
  } else if (!includeVoided) {
    conditions.push('is_voided = 0')
  }
  if (status === 'PAID' || status === 'PART PAID') {
    conditions.push('payment_status = ?')
    bindings.push(status)
    if (status === 'PAID' || status === 'PART PAID') conditions.push('is_voided = 0')
  }
  if (q) {
    const bare = q.replace(/^#/, '')
    conditions.push(
      '(receipt_number LIKE ? OR customer_name LIKE ? OR customer_phone LIKE ? OR pi_number LIKE ? OR payment_reference LIKE ? OR description LIKE ?)'
    )
    const pat = '%' + bare + '%'
    bindings.push(pat, pat, pat, pat, pat, pat)
  }
  if (ISO_DATE.test(from)) {
    conditions.push('receipt_date >= ?')
    bindings.push(from)
  }
  if (ISO_DATE.test(to)) {
    conditions.push('receipt_date <= ?')
    bindings.push(to)
  }

  const where = conditions.length ? 'WHERE ' + conditions.join(' AND ') : ''
  try {
    const { results } = await auth.db
      .prepare(
        `SELECT * FROM receipts ${where}
         ORDER BY CAST(receipt_number AS INTEGER) DESC, created_at DESC
         LIMIT 5000`
      )
      .bind(...bindings)
      .all<ReceiptRow>()

    const seq = await auth.db
      .prepare('SELECT next_number FROM receipt_sequence WHERE id = 1')
      .first<{ next_number: number }>()

    return staffJson({
      receipts: results.map(receiptOut),
      summary: summarizeReceipts(results),
      nextReceiptNumber: formatReceiptNumber(seq?.next_number ?? 10001),
      paymentMethods: RECEIPT_PAYMENT_METHODS,
      user: { username: auth.user.username, displayName: auth.user.displayName, role: auth.user.role },
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to load receipts'
    return staffJson({ error: message }, 500)
  }
}

/** Atomically allocates the next receipt number (first receipt = 10001). */
async function allocateNextReceiptNumber(db: D1Database): Promise<number> {
  const row = await db
    .prepare(
      'UPDATE receipt_sequence SET next_number = next_number + 1 WHERE id = 1 RETURNING next_number - 1 AS assigned_number'
    )
    .first<{ assigned_number: number }>()
  if (!row || typeof row.assigned_number !== 'number') {
    throw new Error('Receipt sequence is not initialised')
  }
  return row.assigned_number
}

async function existingId(db: D1Database, table: 'invoices' | 'sales_records' | 'deposits', id: string | null) {
  if (!id) return null
  const row = await db.prepare(`SELECT id FROM ${table} WHERE id = ? LIMIT 1`).bind(id).first<{ id: string }>()
  return row?.id ?? null
}

export async function POST(req: NextRequest) {
  const auth = await requireStaffAuth()
  if (auth.errorResponse) return auth.errorResponse

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null
    if (!body || typeof body !== 'object') return staffJson({ error: 'Invalid receipt data' }, 400)

    let n
    try {
      n = normalizeReceiptInput(body, { today: todayIsoDate(), receivedBy: auth.user.displayName })
    } catch (err) {
      if (err instanceof ReceiptInputError) return staffJson({ error: err.message }, 400)
      throw err
    }

    let invoiceId = await existingId(auth.db, 'invoices', n.invoice_id)
    if (!invoiceId && n.pi_number && /^\d+$/.test(n.pi_number)) {
      const inv = await auth.db
        .prepare('SELECT id FROM invoices WHERE invoice_number = ? ORDER BY created_at DESC LIMIT 1')
        .bind(Number(n.pi_number))
        .first<{ id: string }>()
      invoiceId = inv?.id ?? null
    }
    const saleId = await existingId(auth.db, 'sales_records', n.sale_id)
    const depositId = await existingId(auth.db, 'deposits', n.deposit_id)

    const assigned = await allocateNextReceiptNumber(auth.db)
    const receiptNumber = formatReceiptNumber(assigned)
    const id = crypto.randomUUID()
    const verifyToken = generateVerifyToken()

    await auth.db
      .prepare(
        `INSERT INTO receipts (
           id, receipt_number, receipt_date, pi_number, invoice_id, sale_id, deposit_id,
           customer_name, customer_phone, customer_address, description, items_json,
           total_order_amount, amount_paid_now, total_paid_to_date, balance_remaining,
           amount_in_words, payment_method, payment_reference, payment_status,
           received_by, notes, verify_token, created_by_user_id, created_by_username
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        id,
        receiptNumber,
        n.receipt_date,
        n.pi_number,
        invoiceId,
        saleId,
        depositId,
        n.customer_name,
        n.customer_phone,
        n.customer_address,
        n.description,
        n.items.length ? JSON.stringify(n.items) : null,
        n.total_order_amount,
        n.amount_paid_now,
        n.total_paid_to_date,
        n.balance_remaining,
        n.amount_in_words,
        n.payment_method,
        n.payment_reference,
        n.payment_status,
        n.received_by,
        n.notes,
        verifyToken,
        auth.user.id,
        auth.user.username
      )
      .run()

    // Mirror the payment as a deposit on the linked PI (part payment or full payment).
    let depositSync: string = 'skipped'
    try {
      depositSync = await syncDepositForReceipt(auth.db, id, auth.user.id)
    } catch {
      depositSync = 'failed'
    }

    const created = await auth.db.prepare('SELECT * FROM receipts WHERE id = ?').bind(id).first<ReceiptRow>()
    return staffJson({ receipt: created ? receiptOut(created) : null, depositSync }, 201)
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to create receipt'
    return staffJson({ error: message }, 500)
  }
}
