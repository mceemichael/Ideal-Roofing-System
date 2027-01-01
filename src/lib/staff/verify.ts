/**
 * Public invoice authenticity verification helpers (QR code on the A4 proforma).
 * Pure functions only, so they can be unit tested without the Worker runtime.
 */

export const VERIFY_BASE_URL = 'https://idealroofingsystem.com/verify/'

/** 16 random bytes -> 32 lowercase hex chars (128 bits of entropy). */
export function generateVerifyToken(): string {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  let out = ''
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0')
  }
  return out
}

/** Tokens are exactly 32 lowercase hex characters. Anything else is "not found". */
export function isValidVerifyTokenFormat(token: unknown): token is string {
  return typeof token === 'string' && /^[0-9a-f]{32}$/.test(token)
}

export function buildVerifyUrl(token: string): string {
  return VERIFY_BASE_URL + token + '/'
}

export type VerificationState = 'authentic' | 'void' | 'not_found'

/** Minimal invoice shape needed to decide what the public page shows. */
export interface VerifiableInvoice {
  status: string
}

export function getVerificationState(
  token: unknown,
  invoice: VerifiableInvoice | null | undefined
): VerificationState {
  if (!isValidVerifyTokenFormat(token) || !invoice) return 'not_found'
  return invoice.status === 'void' ? 'void' : 'authentic'
}

/**
 * Formats a D1 UTC timestamp ("YYYY-MM-DD HH:MM:SS") as a Lagos (UTC+1) date.
 * Falls back to the raw date part if parsing fails.
 */
export function formatVoidedDate(voidedAt: string | null | undefined): string {
  if (!voidedAt) return ''
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(voidedAt)
  if (!m) return voidedAt
  if (!m[4]) return m[3] + '/' + m[2] + '/' + m[1]
  const utc = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || '0'))
  const lagos = new Date(utc + 60 * 60 * 1000)
  const dd = String(lagos.getUTCDate()).padStart(2, '0')
  const mm = String(lagos.getUTCMonth() + 1).padStart(2, '0')
  return dd + '/' + mm + '/' + lagos.getUTCFullYear()
}
