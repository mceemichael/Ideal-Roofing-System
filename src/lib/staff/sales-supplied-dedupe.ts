// Pure validation & deduplication rules for Sales Supplied/Source and PI + line-item uniqueness.
// Zero relative/runtime imports so unit tests can import it directly with node --experimental-strip-types.

export type SalesRuleErrorCode =
  | 'ERR_SUPPLIED_REQUIRED'
  | 'ERR_SOURCE_REQUIRED'
  | 'ERR_DUPLICATE_SALE_LINE'
  | 'ERR_DUPLICATE_DEPOSIT_LINE'

export class SalesRuleError extends Error {
  readonly code: SalesRuleErrorCode
  readonly status: number

  constructor(code: SalesRuleErrorCode, status: number, message: string) {
    super(message)
    this.name = 'SalesRuleError'
    this.code = code
    this.status = status
  }
}

export const ERR_SUPPLIED_REQUIRED_MSG =
  'ERR_SUPPLIED_REQUIRED: Please indicate whether each line is Supplied (Yes) or Not supplied (No) before recording.'

export const ERR_SOURCE_REQUIRED_MSG =
  'ERR_SOURCE_REQUIRED: Specify whether this supplied item is From store or Bought in. If not yet supplied, mark Supplied as No to log it as a deposit only.'

export type SuppliedFlag = 'Yes' | 'No'
export type ValidSaleSource = 'From store' | 'Bought in'

export function normalizeSupplied(value: unknown): SuppliedFlag | null {
  if (value === true) return 'Yes'
  if (value === false) return 'No'
  if (value === null || value === undefined) return null
  const s = String(value).trim().toLowerCase()
  if (s === 'yes' || s === 'true' || s === '1') return 'Yes'
  if (s === 'no' || s === 'false' || s === '0') return 'No'
  return null
}

export function normalizeValidSource(value: unknown): ValidSaleSource | null {
  if (value === null || value === undefined) return null
  const s = String(value).trim().toLowerCase().replace(/\s+/g, ' ')
  if (s === 'from store') return 'From store'
  if (s === 'bought in') return 'Bought in'
  return null
}

/**
 * Validates Supplied (Yes / No) and Source (From store / Bought in when Supplied = Yes).
 * Throws SalesRuleError with ERR_SUPPLIED_REQUIRED or ERR_SOURCE_REQUIRED on failure.
 */
export function validateSuppliedAndSource(
  suppliedRaw: unknown,
  sourceRaw: unknown
): { supplied: SuppliedFlag; source: ValidSaleSource | null } {
  const supplied = normalizeSupplied(suppliedRaw)
  if (!supplied) {
    throw new SalesRuleError('ERR_SUPPLIED_REQUIRED', 400, ERR_SUPPLIED_REQUIRED_MSG)
  }
  if (supplied === 'Yes') {
    const source = normalizeValidSource(sourceRaw)
    if (!source) {
      throw new SalesRuleError('ERR_SOURCE_REQUIRED', 400, ERR_SOURCE_REQUIRED_MSG)
    }
    return { supplied: 'Yes', source }
  }
  // supplied === 'No' -> deposit-only (no store/bought-in source yet)
  return { supplied: 'No', source: null }
}

/** Normalizes a PI number for deduplication: trimmed, leading '#' stripped, uppercased. Empty / N/A -> ''. */
export function normalizePiKey(piNumber: string | null | undefined): string {
  if (!piNumber) return ''
  const cleaned = String(piNumber).trim().replace(/^#+/, '').trim().toUpperCase()
  if (!cleaned || cleaned === 'N/A' || cleaned === 'NA' || cleaned === '-') return ''
  return cleaned
}

/** Normalizes a line-item text component: trimmed, lowercased, collapsed whitespace. */
export function normalizeTextPart(value: string | null | undefined): string {
  if (!value) return ''
  return String(value).trim().replace(/\s+/g, ' ').toLowerCase()
}

/** Normalized composite key for a line item (product + colour + grade). */
export function normalizeLineItemKey(
  productOrItem: string | null | undefined,
  colour?: string | null,
  grade?: string | null
): string {
  return [
    normalizeTextPart(productOrItem),
    normalizeTextPart(colour),
    normalizeTextPart(grade),
  ].join('|')
}

export function formatLineItemLabel(
  productOrItem: string | null | undefined,
  colour?: string | null,
  grade?: string | null
): string {
  return [productOrItem, colour, grade]
    .map((p) => (p ? String(p).trim() : ''))
    .filter(Boolean)
    .join(' · ')
}

/**
 * Builds a unique key for (PI number, product, colour, grade).
 * Returns null if PI number or product/item is empty (no PI-based deduplication applies).
 */
export function buildPiLineKey(
  piNumber: string | null | undefined,
  productOrItem: string | null | undefined,
  colour?: string | null,
  grade?: string | null
): string | null {
  const pi = normalizePiKey(piNumber)
  const item = normalizeTextPart(productOrItem)
  if (!pi || !item) return null
  return pi + '::' + normalizeLineItemKey(productOrItem, colour, grade)
}

export interface PiLineCandidate {
  id?: string | null
  pi_number?: string | null
  invoice_number_text?: string | null
  product_or_item?: string | null
  colour?: string | null
  grade?: string | null
  is_voided?: number | null
  source?: string | null
  supply_status?: string | null
}

function candidatePi(c: PiLineCandidate): string | null | undefined {
  return c.pi_number !== undefined ? c.pi_number : c.invoice_number_text
}

export function duplicateSaleError(
  piNumber: string | null | undefined,
  productOrItem: string | null | undefined,
  colour?: string | null,
  grade?: string | null
): SalesRuleError {
  const pi = normalizePiKey(piNumber)
  const label = formatLineItemLabel(productOrItem, colour, grade) || 'this item'
  return new SalesRuleError(
    'ERR_DUPLICATE_SALE_LINE',
    409,
    `ERR_DUPLICATE_SALE_LINE: PI #${pi} already has an active sale recorded for ${label}.`
  )
}

export function duplicateDepositError(
  piNumber: string | null | undefined,
  productOrItem: string | null | undefined,
  colour?: string | null,
  grade?: string | null
): SalesRuleError {
  const pi = normalizePiKey(piNumber)
  const label = formatLineItemLabel(productOrItem, colour, grade) || 'this item'
  return new SalesRuleError(
    'ERR_DUPLICATE_DEPOSIT_LINE',
    409,
    `ERR_DUPLICATE_DEPOSIT_LINE: PI #${pi} already has a deposit recorded for ${label}.`
  )
}

/**
 * Checks whether a batch of incoming lines contains duplicate (PI, product, colour, grade) entries.
 * Returns the index of the first duplicate line and the matching SalesRuleError, or null if clean.
 */
export function findBatchDuplicate(
  lines: Array<PiLineCandidate & { supplied?: SuppliedFlag | null }>
): { index: number; error: SalesRuleError } | null {
  const seen = new Map<string, number>()
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const key = buildPiLineKey(candidatePi(line), line.product_or_item, line.colour, line.grade)
    if (!key) continue
    if (seen.has(key)) {
      const err =
        line.supplied === 'No'
          ? duplicateDepositError(candidatePi(line), line.product_or_item, line.colour, line.grade)
          : duplicateSaleError(candidatePi(line), line.product_or_item, line.colour, line.grade)
      return { index: i, error: err }
    }
    seen.set(key, i)
  }
  return null
}

/** Checks if an active (non-voided) sale already exists for the same PI + line item. */
export function hasActiveSaleDuplicate(
  candidate: PiLineCandidate,
  existingSales: readonly PiLineCandidate[],
  excludeSaleId?: string | null
): boolean {
  const key = buildPiLineKey(candidatePi(candidate), candidate.product_or_item, candidate.colour, candidate.grade)
  if (!key) return false
  for (const row of existingSales) {
    if (row.is_voided) continue
    if (excludeSaleId && row.id === excludeSaleId) continue
    const rowKey = buildPiLineKey(candidatePi(row), row.product_or_item, row.colour, row.grade)
    if (rowKey === key) return true
  }
  return false
}

/**
 * Checks if an existing non-receipt deposit already exists for the same PI + line item.
 * Mirrored e-receipt deposits (source = 'receipt') are PI-level payment records and do not
 * block line-item entries; they have their own (receipt_id, invoice_id) uniqueness.
 */
export function hasActiveDepositDuplicate(
  candidate: PiLineCandidate,
  existingDeposits: readonly PiLineCandidate[],
  excludeDepositId?: string | null
): boolean {
  const key = buildPiLineKey(candidatePi(candidate), candidate.product_or_item, candidate.colour, candidate.grade)
  if (!key) return false
  for (const row of existingDeposits) {
    if (row.source === 'receipt') continue
    if (excludeDepositId && row.id === excludeDepositId) continue
    const rowKey = buildPiLineKey(candidatePi(row), row.product_or_item, row.colour, row.grade)
    if (rowKey === key) return true
  }
  return false
}

/**
 * Finds a pending deposit matching a newly recorded Supplied sale so it can be marked Supplied
 * and linked via linked_sale_id.
 */
export function findMatchingPendingDeposit<T extends PiLineCandidate & { id: string }>(
  sale: PiLineCandidate,
  deposits: readonly T[],
  preferredDepositId?: string | null
): T | null {
  if (preferredDepositId) {
    const byId = deposits.find((d) => d.id === preferredDepositId && d.supply_status !== 'Supplied')
    if (byId) return byId
  }
  const key = buildPiLineKey(candidatePi(sale), sale.product_or_item, sale.colour, sale.grade)
  if (!key) return null
  return (
    deposits.find((d) => {
      if (d.source === 'receipt') return false
      if (d.supply_status === 'Supplied') return false
      const dKey = buildPiLineKey(candidatePi(d), d.product_or_item, d.colour, d.grade)
      return dKey === key
    }) ?? null
  )
}
