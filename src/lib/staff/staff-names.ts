/**
 * Staff full names shown on Proforma Invoices ("Prepared By") and E-Receipts ("Issued By").
 *
 * The portal stores the signed-in user's display name, which used to be a short
 * name (Folake, Jennifer, Chibuzo). Staff asked for full names everywhere, so
 * legacy short names are mapped to the full name when a document is saved.
 */

export const STAFF_FULL_NAMES = {
  folake: 'Folake Shotayo',
  jennifer: 'Jennifer Ogbodo',
  admin: 'Michael Chibuzo',
} as const

const LEGACY_TO_FULL: Record<string, string> = {
  folake: STAFF_FULL_NAMES.folake,
  'ms folake': STAFF_FULL_NAMES.folake,
  jennifer: STAFF_FULL_NAMES.jennifer,
  'ms jennifer': STAFF_FULL_NAMES.jennifer,
  admin: STAFF_FULL_NAMES.admin,
  chibuzo: STAFF_FULL_NAMES.admin,
  'chibuzo (admin)': STAFF_FULL_NAMES.admin,
  'admin (chibuzo)': STAFF_FULL_NAMES.admin,
}

/**
 * Returns the staff member's full name when `name` is a known legacy short name
 * (case-insensitive, ignores surrounding/extra spaces). Any other value is
 * returned trimmed but otherwise unchanged.
 */
export function fullStaffName(name: string | null | undefined): string {
  const trimmed = String(name ?? '').trim().replace(/\s+/g, ' ')
  return LEGACY_TO_FULL[trimmed.toLowerCase()] ?? trimmed
}
