// PDF filename helpers for the Ideal Roofing System staff portal.
// Browsers suggest document.title as the file name when a page is printed / saved as PDF,
// so the print pages set their title to the name staff already use in OneDrive:
//   Proforma Invoice: <Client>_PI_<Product>_<PI No>        e.g. Ms Modupe_PI_Milano_38003
//   E-Receipt:        <Client>_Receipt_<Product>_<Receipt No>  e.g. Tommy-Tek_Receipt_Roof_Paint_10005
// Pure functions with ZERO imports so unit tests can load this file directly.

export interface PdfNameItem {
  item_name?: string | null
  name?: string | null
}

export interface InvoicePdfNameInput {
  customer_name?: string | null
  invoice_number?: string | number | null
  category_key?: string | null
  service_desc?: string | null
  items?: ReadonlyArray<PdfNameItem | string> | null
}

/** A Proforma Invoice linked to a receipt (the receipt's own PI or one of its allocations). */
export interface ReceiptLinkedInvoice {
  invoice_number?: string | number | null
  category_key?: string | null
  service_desc?: string | null
  items?: ReadonlyArray<PdfNameItem | string> | null
}

export interface ReceiptPdfNameInput {
  customer_name?: string | null
  receipt_number?: string | number | null
  description?: string | null
  project_description?: string | null
  category?: string | null
  category_key?: string | null
  items?: ReadonlyArray<PdfNameItem | string> | null
  allocations?: ReadonlyArray<{ pi_number?: string | null; category_name?: string | null }> | null
  linked_invoices?: ReadonlyArray<ReceiptLinkedInvoice> | null
}

type ProductGroup = 'stone' | 'aluminium' | 'water' | 'paint' | 'aluzinc' | 'unknown'

const STONE_PROFILES: ReadonlyArray<[RegExp, string]> = [
  [/\bmilano\b/i, 'Milano'],
  [/\bbond\b/i, 'Bond'],
  [/\bshingles?\b/i, 'Shingle'],
  [/\bromania\b/i, 'Romania'],
  [/\broman\b/i, 'Roman'],
  [/\bclassic\b/i, 'Classic'],
  [/\bwood[\s_-]*shake\b/i, 'Wood Shake'],
]

const ALUMINIUM_PROFILES: ReadonlyArray<[RegExp, string]> = [
  [/\blong[\s_-]*span\b/i, 'Longspan'],
  [/\bstep[\s_-]*tiles?\b/i, 'Steptiles'],
  [/\bmetcoppo\b/i, 'Metcoppo'],
]

function text(v: unknown): string {
  if (v === null || v === undefined) return ''
  return String(v)
}

function itemNames(items: ReadonlyArray<PdfNameItem | string> | null | undefined): string[] {
  if (!items) return []
  return items.map((it) => (typeof it === 'string' ? it : text(it?.item_name ?? it?.name)))
}

/** Normalizes category keys and labels: 'stone-coated', 'stone_coated', 'Stone-coated' -> 'stone coated'. */
function normCategory(v: unknown): string {
  return text(v).toLowerCase().replace(/[_\-]+/g, ' ').replace(/\s+/g, ' ').trim()
}

function groupFromCategory(v: unknown): ProductGroup {
  const c = normCategory(v)
  if (!c) return 'unknown'
  if (c.includes('stone')) return 'stone'
  if (/alu\s*zinc/.test(c)) return 'aluzinc'
  if (c.includes('alumin')) return 'aluminium'
  if (c.includes('water') || c.includes('gutter')) return 'water'
  if (c.includes('paint')) return 'paint'
  return 'unknown'
}

/** Guesses the product group from free text (receipt description / item names) when no category is known. */
function groupFromText(t: string): ProductGroup {
  if (/stone[\s_-]*coat|gerard|stonetile/i.test(t) || STONE_PROFILES.some(([re]) => re.test(t))) return 'stone'
  if (/alu[\s_-]*zinc/i.test(t)) return 'aluzinc'
  if (/roof[\s_-]*paint|\bpaint\b/i.test(t)) return 'paint'
  if (/water[\s_-]*collector|rain[\s_-]*gutter/i.test(t)) return 'water'
  if (/alumin/i.test(t) || ALUMINIUM_PROFILES.some(([re]) => re.test(t))) return 'aluminium'
  return 'unknown'
}

function firstProfile(t: string, profiles: ReadonlyArray<[RegExp, string]>): string | null {
  for (const [re, label] of profiles) if (re.test(t)) return label
  return null
}

/**
 * Product part of the file name.
 * itemText: line-item names (checked first). otherText: service / project description (checked second).
 */
export function derivePdfProduct(
  category: unknown,
  itemText: string,
  otherText: string,
  fallback: string,
): string {
  let group = groupFromCategory(category)
  if (group === 'unknown') group = groupFromText(itemText + ' ' + otherText)
  switch (group) {
    case 'stone':
      return (
        firstProfile(itemText, STONE_PROFILES) ?? firstProfile(otherText, STONE_PROFILES) ?? 'Stone-Coated'
      )
    case 'aluminium':
      return (
        firstProfile(itemText, ALUMINIUM_PROFILES) ??
        firstProfile(otherText, ALUMINIUM_PROFILES) ??
        'Aluminium'
      )
    case 'water':
      return 'Water Collector'
    case 'paint':
      return 'Roof_Paint'
    case 'aluzinc':
      return 'Alu Zinc'
    default:
      return fallback
  }
}

/**
 * Removes characters that are illegal in Windows / macOS / iOS file names
 * (/ \ : * ? " < > | and control characters), collapses repeated spaces and
 * trims leading/trailing spaces and dots. Normal spaces, hyphens, underscores
 * and internal dots (e.g. "Arc. Seyi") are kept.
 */
export function sanitizeFilenamePart(value: unknown): string {
  return text(value)
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/[\/\\:*?"<>|]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.]+|[\s.]+$/g, '')
}

function joinName(client: string, kind: 'PI' | 'Receipt', product: string, number: string): string {
  const parts = [client || 'Client', kind, product, number].filter((p) => p !== '')
  return sanitizeFilenamePart(parts.join('_'))
}

/** <Client>_PI_<Product>_<PI No> */
export function buildInvoicePdfTitle(invoice: InvoicePdfNameInput): string {
  const items = itemNames(invoice.items).join(' | ')
  const product = derivePdfProduct(invoice.category_key, items, text(invoice.service_desc), 'Order')
  return joinName(
    sanitizeFilenamePart(invoice.customer_name),
    'PI',
    sanitizeFilenamePart(product),
    sanitizeFilenamePart(invoice.invoice_number),
  )
}

/** <Client>_Receipt_<Product>_<Receipt No> */
export function buildReceiptPdfTitle(receipt: ReceiptPdfNameInput): string {
  const receiptItems = itemNames(receipt.items).join(' | ')
  const receiptText = [receipt.description, receipt.project_description].map(text).join(' | ')
  const linked = receipt.linked_invoices ?? []
  const allocations = receipt.allocations ?? []

  const products: string[] = []
  if (linked.length > 0) {
    for (const inv of linked) {
      const items = itemNames(inv.items).join(' | ')
      products.push(
        derivePdfProduct(inv.category_key, items || receiptItems, text(inv.service_desc) || receiptText, ''),
      )
    }
  } else if (allocations.length > 1) {
    for (const a of allocations) {
      products.push(derivePdfProduct(a.category_name, receiptItems, receiptText, ''))
    }
  } else {
    const category =
      receipt.category_key ?? receipt.category ?? (allocations.length === 1 ? allocations[0].category_name : null)
    products.push(derivePdfProduct(category, receiptItems, receiptText, ''))
  }

  const distinct: string[] = []
  for (const p of products) if (p && !distinct.includes(p)) distinct.push(p)
  const product = distinct.length > 0 ? distinct.join('_') : 'Payment'

  return joinName(
    sanitizeFilenamePart(receipt.customer_name),
    'Receipt',
    sanitizeFilenamePart(product),
    sanitizeFilenamePart(receipt.receipt_number),
  )
}
