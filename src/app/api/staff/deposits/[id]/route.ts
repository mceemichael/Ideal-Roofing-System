import { NextRequest } from 'next/server'
import { requireStaffAuth, staffJson } from '@/lib/staff/auth'
import type { DepositRow } from '@/lib/staff/db'
import { computeDepositBalance } from '@/lib/staff/math'
import { recalcInvoiceDepositBalances } from '@/lib/staff/receipt-deposits'
import {
  duplicateDepositError,
  hasActiveDepositDuplicate,
  normalizePiKey,
  type PiLineCandidate,
} from '@/lib/staff/sales-supplied-dedupe'

export const dynamic = 'force-dynamic'

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffAuth()
  if (auth.errorResponse) return auth.errorResponse
  const { id } = await context.params

  const deposit = await auth.db
    .prepare('SELECT * FROM deposits WHERE id = ? LIMIT 1')
    .bind(id)
    .first<DepositRow>()

  if (!deposit) {
    return staffJson({ error: 'Deposit record not found' }, 404)
  }

  return staffJson({ deposit })
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffAuth()
  if (auth.errorResponse) return auth.errorResponse

  const { id } = await context.params

  try {
    const existing = await auth.db
      .prepare('SELECT * FROM deposits WHERE id = ? LIMIT 1')
      .bind(id)
      .first<DepositRow>()

    if (!existing) {
      return staffJson({ error: 'Deposit record not found' }, 404)
    }

    const body = (await req.json()) as {
      depositDate?: string
      clientName?: string
      totalCost?: number
      amountPaid?: number
      deliveryStatus?: 'Delivered' | 'Not Delivered'
      notes?: string
      productOrItem?: string | null
      colour?: string | null
      grade?: string | null
      supplyStatus?: 'Pending' | 'Supplied'
    }

    const depositDate = body.depositDate !== undefined ? body.depositDate.trim() : existing.deposit_date
    const clientName = body.clientName !== undefined ? body.clientName.trim() : existing.client_name
    const totalCost =
      body.totalCost !== undefined ? Math.round(Number(body.totalCost)) : existing.total_cost
    const amountPaid =
      body.amountPaid !== undefined ? Math.round(Number(body.amountPaid)) : existing.amount_paid
    const deliveryStatus =
      body.deliveryStatus !== undefined
        ? body.deliveryStatus === 'Delivered'
          ? 'Delivered'
          : 'Not Delivered'
        : existing.delivery_status
    const notes = body.notes !== undefined ? body.notes.trim() : existing.notes
    const productOrItem =
      body.productOrItem !== undefined ? (body.productOrItem || '').trim() || null : (existing.product_or_item ?? null)
    const colour = body.colour !== undefined ? (body.colour || '').trim() || null : (existing.colour ?? null)
    const grade = body.grade !== undefined ? (body.grade || '').trim() || null : (existing.grade ?? null)
    const supplyStatus =
      body.supplyStatus === 'Pending' || body.supplyStatus === 'Supplied'
        ? body.supplyStatus
        : existing.supply_status || (deliveryStatus === 'Delivered' ? 'Supplied' : 'Pending')

    if (!clientName) {
      return staffJson({ error: 'Client name cannot be empty' }, 400)
    }

    // Enforce duplicate deposit protection when PI + item is set
    if (normalizePiKey(existing.invoice_number_text) && productOrItem) {
      const { results: otherDeps } = await auth.db
        .prepare(
          `SELECT id, invoice_number_text, product_or_item, colour, grade, source, supply_status
           FROM deposits
           WHERE id <> ? AND COALESCE(source, 'manual') <> 'receipt'`
        )
        .bind(id)
        .all<PiLineCandidate>()
      if (
        hasActiveDepositDuplicate(
          { pi_number: existing.invoice_number_text, product_or_item: productOrItem, colour, grade },
          otherDeps ?? [],
          id
        )
      ) {
        const err = duplicateDepositError(existing.invoice_number_text, productOrItem, colour, grade)
        return staffJson({ error: err.message, code: err.code }, err.status)
      }
    }

    const balanceAmount = computeDepositBalance(totalCost, amountPaid)

    await auth.db
      .prepare(
        `UPDATE deposits
         SET deposit_date = ?, client_name = ?, total_cost = ?, amount_paid = ?,
             balance_amount = ?, delivery_status = ?, notes = ?,
             product_or_item = ?, colour = ?, grade = ?, supply_status = ?,
             updated_at = datetime('now')
         WHERE id = ?`
      )
      .bind(
        depositDate,
        clientName,
        totalCost,
        amountPaid,
        balanceAmount,
        deliveryStatus,
        notes,
        productOrItem,
        colour,
        grade,
        supplyStatus,
        id
      )
      .run()

    if (existing.invoice_id && existing.source !== 'sale_pending_supply') {
      await recalcInvoiceDepositBalances(auth.db, existing.invoice_id)
    }

    const updated = await auth.db
      .prepare('SELECT * FROM deposits WHERE id = ?')
      .bind(id)
      .first<DepositRow>()

    return staffJson({ deposit: updated })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to update deposit'
    return staffJson({ error: message }, 400)
  }
}
