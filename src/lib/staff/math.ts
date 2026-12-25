export type DiscountType = 'none' | 'fixed' | 'percent'

export interface InvoiceLineInput {
  itemName: string
  quantity: number
  unit: string
  unitPrice: number
  priceItemId?: string | null
  isCustom: boolean
}

export interface ComputedInvoiceLine extends InvoiceLineInput {
  amount: number
}

export interface ComputedInvoiceTotals {
  items: ComputedInvoiceLine[]
  subtotal: number
  discountType: DiscountType
  discountValue: number
  discountAmount: number
  totalCost: number
}

/**
 * Computes a single line amount in integer Naira (NGN).
 * Validates finite non-negative unit price and positive quantity.
 */
export function computeLineAmount(quantity: number, unitPrice: number): number {
  if (!Number.isFinite(quantity) || quantity <= 0) {
    throw new Error('Line item quantity must be greater than zero')
  }
  if (!Number.isFinite(unitPrice) || unitPrice < 0) {
    throw new Error('Line item unit price must be zero or greater')
  }
  return Math.round(quantity * unitPrice)
}

/**
 * Server-side authoritative invoice math.
 * Never trusts client-submitted line amounts, subtotals, discounts, or totals.
 */
export function computeInvoiceTotals(
  rawItems: InvoiceLineInput[],
  discountType: DiscountType = 'none',
  discountValue: number = 0
): ComputedInvoiceTotals {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    throw new Error('Invoice must include at least one line item')
  }

  const items: ComputedInvoiceLine[] = rawItems.map((item, idx) => {
    const name = (item.itemName || '').trim()
    if (!name) {
      throw new Error(`Line item #${idx + 1} is missing an item name`)
    }
    const qty = Number(item.quantity)
    const price = Math.round(Number(item.unitPrice))
    const amount = computeLineAmount(qty, price)
    return {
      itemName: name,
      quantity: qty,
      unit: (item.unit || '').trim(),
      unitPrice: price,
      priceItemId: item.priceItemId ?? null,
      isCustom: Boolean(item.isCustom),
      amount,
    }
  })

  const subtotal = items.reduce((sum, line) => sum + line.amount, 0)

  let normalizedType: DiscountType = discountType
  if (normalizedType !== 'none' && normalizedType !== 'fixed' && normalizedType !== 'percent') {
    throw new Error('Invalid discount type')
  }

  const rawDiscountVal = Number(discountValue)
  if (!Number.isFinite(rawDiscountVal) || rawDiscountVal < 0) {
    throw new Error('Discount value must be zero or greater')
  }

  let normalizedDiscountValue = 0
  let discountAmount = 0

  if (normalizedType === 'fixed') {
    normalizedDiscountValue = Math.round(rawDiscountVal)
    discountAmount = Math.min(subtotal, normalizedDiscountValue)
  } else if (normalizedType === 'percent') {
    if (rawDiscountVal > 100) {
      throw new Error('Percentage discount cannot exceed 100%')
    }
    normalizedDiscountValue = rawDiscountVal
    discountAmount = Math.min(subtotal, Math.round((subtotal * rawDiscountVal) / 100))
  } else {
    normalizedType = 'none'
    normalizedDiscountValue = 0
    discountAmount = 0
  }

  const totalCost = Math.max(0, subtotal - discountAmount)

  return {
    items,
    subtotal,
    discountType: normalizedType,
    discountValue: normalizedDiscountValue,
    discountAmount,
    totalCost,
  }
}

/**
 * Server-side deposit balance calculation.
 * Never drops below 0.
 */
export function computeDepositBalance(totalCost: number, amountPaid: number): number {
  if (!Number.isFinite(totalCost) || totalCost < 0) {
    throw new Error('Total cost must be zero or greater')
  }
  if (!Number.isFinite(amountPaid) || amountPaid < 0) {
    throw new Error('Amount paid must be zero or greater')
  }
  return Math.max(0, Math.round(totalCost) - Math.round(amountPaid))
}
