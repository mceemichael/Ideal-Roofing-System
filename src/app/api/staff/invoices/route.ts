import { NextRequest } from 'next/server'
import { requireStaffAuth, staffJson } from '@/lib/staff/auth'
import { VALID_CATEGORY_KEYS, todayIsoDate } from '@/lib/staff/constants'
import {
  allocateNextInvoiceNumber,
  type InvoiceRow,
  type PriceItemRow,
} from '@/lib/staff/db'
import { computeInvoiceTotals, type DiscountType, type InvoiceLineInput } from '@/lib/staff/math'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const auth = await requireStaffAuth()
  if (auth.errorResponse) return auth.errorResponse

  const sp = req.nextUrl.searchParams
  const q = (sp.get('q') || '').trim()
  const category = (sp.get('category') || '').trim()
  const status = (sp.get('status') || '').trim()
  const staff = (sp.get('staff') || '').trim()
  const from = (sp.get('from') || '').trim()
  const to = (sp.get('to') || '').trim()
  const limit = Math.min(200, Math.max(1, Number(sp.get('limit')) || 100))

  const conditions: string[] = []
  const bindings: (string | number)[] = []

  if (q) {
    conditions.push(
      '(CAST(i.invoice_number AS TEXT) LIKE ? OR i.customer_name LIKE ? OR i.customer_location LIKE ? OR i.customer_phone LIKE ?)'
    )
    const pat = `%${q}%`
    bindings.push(pat, pat, pat, pat)
  }
  if (category) {
    conditions.push('i.category_key = ?')
    bindings.push(category)
  }
  if (status === 'active' || status === 'void') {
    conditions.push('i.status = ?')
    bindings.push(status)
  }
  if (staff) {
    conditions.push('i.prepared_by LIKE ?')
    bindings.push(`%${staff}%`)
  }
  if (from) {
    conditions.push('i.issue_date >= ?')
    bindings.push(from)
  }
  if (to) {
    conditions.push('i.issue_date <= ?')
    bindings.push(to)
  }

  const where = conditions.length ? 'WHERE ' + conditions.join(' AND ') : ''
  const { results } = await auth.db
    .prepare(
      `SELECT i.*, c.label AS category_label
       FROM invoices i
       JOIN categories c ON c.key = i.category_key
       ${where}
       ORDER BY i.created_at DESC, i.invoice_number DESC
       LIMIT ?`
    )
    .bind(...bindings, limit)
    .all<InvoiceRow & { category_label: string }>()

  return staffJson({ invoices: results })
}

interface IncomingLine {
  priceItemId?: string | null
  itemName?: string
  quantity?: number
  unit?: string
  unitPrice?: number
  isCustom?: boolean
}

export async function POST(req: NextRequest) {
  const auth = await requireStaffAuth()
  if (auth.errorResponse) return auth.errorResponse

  try {
    const body = (await req.json()) as {
      categoryKey?: string
      issueDate?: string
      customerName?: string
      customerLocation?: string
      customerState?: string
      customerPhone?: string
      serviceDesc?: string
      gauge?: string
      furtherSpecs?: string
      colour?: string
      preparedBy?: string
      discountType?: DiscountType
      discountValue?: number
      items?: IncomingLine[]
    }

    const categoryKey = (body.categoryKey || '').trim()
    if (!(VALID_CATEGORY_KEYS as readonly string[]).includes(categoryKey)) {
      return staffJson({ error: 'Valid invoice category is required' }, 400)
    }

    const customerName = (body.customerName || '').trim()
    if (!customerName) {
      return staffJson({ error: 'Customer name is required' }, 400)
    }

    const issueDate = (body.issueDate || todayIsoDate()).trim()
    if (!/^\d{4}-\d{2}-\d{2}$/.test(issueDate)) {
      return staffJson({ error: 'Issue date must be in YYYY-MM-DD format' }, 400)
    }

    const rawLines = Array.isArray(body.items) ? body.items : []
    if (rawLines.length === 0) {
      return staffJson({ error: 'Add at least one line item' }, 400)
    }

    // Load active selling prices for this category so locked price items use authoritative DB prices
    const { results: priceRows } = await auth.db
      .prepare('SELECT * FROM price_items WHERE category_key = ? AND active = 1')
      .bind(categoryKey)
      .all<PriceItemRow>()
    const priceById = new Map(priceRows.map((p) => [p.id, p]))

    const resolvedLines: InvoiceLineInput[] = []
    for (let i = 0; i < rawLines.length; i++) {
      const line = rawLines[i]
      const isCustom = Boolean(line.isCustom) || !line.priceItemId
      const qty = Number(line.quantity)

      if (!isCustom && line.priceItemId) {
        const dbItem = priceById.get(line.priceItemId)
        if (!dbItem) {
          return staffJson(
            { error: `Line #${i + 1}: selected price item is no longer active for this category` },
            400
          )
        }
        resolvedLines.push({
          priceItemId: dbItem.id,
          itemName: dbItem.name,
          unit: dbItem.unit,
          unitPrice: dbItem.unit_price,
          quantity: qty,
          isCustom: false,
        })
      } else {
        resolvedLines.push({
          priceItemId: null,
          itemName: (line.itemName || '').trim(),
          unit: (line.unit || '').trim(),
          unitPrice: Number(line.unitPrice),
          quantity: qty,
          isCustom: true,
        })
      }
    }

    const computed = computeInvoiceTotals(
      resolvedLines,
      body.discountType || 'none',
      body.discountValue ?? 0
    )

    // Atomically allocate sequential 5-digit invoice number ONLY after all validation succeeds
    const invoiceNumber = await allocateNextInvoiceNumber(auth.db, categoryKey)
    const invoiceId = crypto.randomUUID()
    const preparedBy = (body.preparedBy || auth.user.displayName).trim() || auth.user.displayName

    const statements: D1PreparedStatement[] = [
      auth.db
        .prepare(
          `INSERT INTO invoices (
             id, invoice_number, category_key, issue_date,
             customer_name, customer_location, customer_state, customer_phone,
             service_desc, gauge, further_specs, colour,
             prepared_by, created_by_user_id,
             subtotal, discount_type, discount_value, discount_amount, total_cost,
             status
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')`
        )
        .bind(
          invoiceId,
          invoiceNumber,
          categoryKey,
          issueDate,
          customerName,
          (body.customerLocation || '').trim(),
          (body.customerState || '').trim(),
          (body.customerPhone || '').trim(),
          (body.serviceDesc || '').trim(),
          (body.gauge || '').trim(),
          (body.furtherSpecs || '').trim(),
          (body.colour || '').trim(),
          preparedBy,
          auth.user.id,
          computed.subtotal,
          computed.discountType,
          computed.discountValue,
          computed.discountAmount,
          computed.totalCost
        ),
    ]

    computed.items.forEach((item, idx) => {
      statements.push(
        auth.db
          .prepare(
            `INSERT INTO invoice_items (
               id, invoice_id, sort_order, price_item_id, item_name,
               quantity, unit, unit_price, amount, is_custom
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            crypto.randomUUID(),
            invoiceId,
            idx + 1,
            item.priceItemId ?? null,
            item.itemName,
            item.quantity,
            item.unit,
            item.unitPrice,
            item.amount,
            item.isCustom ? 1 : 0
          )
      )
    })

    await auth.db.batch(statements)

    return staffJson(
      {
        invoice: {
          id: invoiceId,
          invoice_number: invoiceNumber,
          category_key: categoryKey,
          issue_date: issueDate,
          customer_name: customerName,
          subtotal: computed.subtotal,
          discount_amount: computed.discountAmount,
          total_cost: computed.totalCost,
        },
      },
      201
    )
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to create invoice'
    return staffJson({ error: message }, 400)
  }
}
