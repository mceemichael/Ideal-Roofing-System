import type { DiscountType } from './math'

/** Minimal shapes needed to build a duplicate draft (subset of DB rows). */
export interface DuplicateSourceInvoice {
  invoice_number: number
  category_key: string
  customer_name: string
  customer_location: string
  customer_state: string
  customer_phone: string
  service_desc: string
  gauge: string
  further_specs: string
  colour: string
  discount_type: DiscountType | string
  discount_value: number
}

export interface DuplicateSourceItem {
  price_item_id: string | null
  item_name: string
  quantity: number
  unit: string
  unit_price: number
  is_custom: number
  list_unit_price?: number | null
}

export interface DuplicatePriceItem {
  id: string
  category_key: string
  name: string
  unit: string
  unit_price: number
  active: number
}

export interface DuplicateLineDraft {
  isCustom: boolean
  priceItemId: string
  itemName: string
  quantity: string
  unit: string
  /** Rate to pre-fill (the rate agreed on the original invoice). */
  unitPrice: string
  /** Current master list price for price-list lines (null for custom lines). */
  listUnitPrice: string | null
  /** True when the original line pointed at a price item that is no longer active. */
  convertedFromInactivePriceItem: boolean
}

export interface InvoiceDuplicateDraft {
  sourceInvoiceNumber: number
  categoryKey: string
  customerName: string
  customerLocation: string
  customerState: string
  customerPhone: string
  serviceDesc: string
  gauge: string
  furtherSpecs: string
  colour: string
  discountType: DiscountType
  discountValue: string
  lines: DuplicateLineDraft[]
}

function normalizeDiscountType(value: string): DiscountType {
  return value === 'fixed' || value === 'percent' ? value : 'none'
}

function toNumberString(value: number): string {
  const n = Number(value)
  return Number.isFinite(n) ? String(n) : '0'
}

/**
 * True when a price-list line was billed at a rate different from the master
 * list price recorded when the invoice was issued.
 */
export function isNegotiatedRate(item: {
  is_custom: number
  unit_price: number
  list_unit_price?: number | null
}): boolean {
  return (
    item.is_custom !== 1 &&
    item.list_unit_price !== null &&
    item.list_unit_price !== undefined &&
    Number(item.unit_price) !== Number(item.list_unit_price)
  )
}

/**
 * Builds the pre-filled "New Invoice" draft for duplicating an existing invoice.
 *
 * - Non-custom lines whose price item is still active (in the same category) are
 *   re-linked to that price item and pre-filled with the ORIGINAL agreed
 *   unit_price, so previously negotiated (haggled) rates carry over. The CURRENT
 *   master list price is carried alongside as listUnitPrice so the form can show
 *   any difference. Quantity is kept from the original.
 * - Non-custom lines whose price item was deactivated/removed become custom lines
 *   carrying the original name, unit, quantity and unit price.
 * - Custom lines are copied as custom lines with their original values.
 *
 * The issue date and "prepared by" are intentionally NOT part of the draft: the
 * form always uses today's date and the currently signed-in user's name.
 */
export function buildInvoiceDuplicateDraft(
  invoice: DuplicateSourceInvoice,
  items: DuplicateSourceItem[],
  priceItems: DuplicatePriceItem[]
): InvoiceDuplicateDraft {
  const activeById = new Map<string, DuplicatePriceItem>()
  for (const p of priceItems) {
    if (p.active === 1 && p.category_key === invoice.category_key) {
      activeById.set(p.id, p)
    }
  }

  const lines: DuplicateLineDraft[] = items.map((item) => {
    const wasCustom = item.is_custom === 1 || !item.price_item_id
    if (!wasCustom && item.price_item_id) {
      const current = activeById.get(item.price_item_id)
      if (current) {
        return {
          isCustom: false,
          priceItemId: current.id,
          itemName: current.name,
          quantity: toNumberString(item.quantity),
          unit: current.unit,
          unitPrice: toNumberString(item.unit_price),
          listUnitPrice: toNumberString(current.unit_price),
          convertedFromInactivePriceItem: false,
        }
      }
    }
    return {
      isCustom: true,
      priceItemId: '',
      itemName: item.item_name,
      quantity: toNumberString(item.quantity),
      unit: item.unit || 'lot',
      unitPrice: toNumberString(item.unit_price),
      listUnitPrice: null,
      convertedFromInactivePriceItem: !wasCustom,
    }
  })

  const discountType = normalizeDiscountType(String(invoice.discount_type || 'none'))

  return {
    sourceInvoiceNumber: invoice.invoice_number,
    categoryKey: invoice.category_key,
    customerName: invoice.customer_name || '',
    customerLocation: invoice.customer_location || '',
    customerState: invoice.customer_state || '',
    customerPhone: invoice.customer_phone || '',
    serviceDesc: invoice.service_desc || '',
    gauge: invoice.gauge || '',
    furtherSpecs: invoice.further_specs || '',
    colour: invoice.colour || '',
    discountType,
    discountValue: discountType === 'none' ? '0' : toNumberString(invoice.discount_value),
    lines,
  }
}
