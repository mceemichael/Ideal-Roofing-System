import { NextRequest } from 'next/server'
import { requireStaffAuth, staffJson } from '@/lib/staff/auth'
import type { DepositRow } from '@/lib/staff/db'
import { computeDepositBalance } from '@/lib/staff/math'
import { recalcInvoiceDepositBalances } from '@/lib/staff/receipt-deposits'

export const dynamic = 'force-dynamic'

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

    if (!clientName) {
      return staffJson({ error: 'Client name cannot be empty' }, 400)
    }

    const balanceAmount = computeDepositBalance(totalCost, amountPaid)

    await auth.db
      .prepare(
        `UPDATE deposits
         SET deposit_date = ?, client_name = ?, total_cost = ?, amount_paid = ?,
             balance_amount = ?, delivery_status = ?, notes = ?, updated_at = datetime('now')
         WHERE id = ?`
      )
      .bind(depositDate, clientName, totalCost, amountPaid, balanceAmount, deliveryStatus, notes, id)
      .run()

    if (existing.invoice_id) await recalcInvoiceDepositBalances(auth.db, existing.invoice_id)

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
