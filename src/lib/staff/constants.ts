export const COMPANY = {
  name: 'IDEAL ROOFING SYSTEM',
  address: 'Address: 83 Dopemu Rd, Agege, Lagos',
  contactLine: 'Tel: 08059431517  |  Email: info@idealroofingsystem.com  |  Web: www.idealroofingsystem.com',
  tin: 'TIN: 2522590322823',
  logoPath: '/staff/ideal-roofing-logo.png',
} as const

export const BANK_ACCOUNTS = [
  { bank: 'Opay', accountNumber: '6115105062', accountName: 'Ideal Roofing Enterprise' },
  { bank: 'Zenith', accountNumber: '1312775714', accountName: 'Ideal Roofing Enterprise' },
  { bank: 'UBA', accountNumber: '1028818114', accountName: 'Ideal Roofing Enterprise' },
] as const

export const PRICE_REVIEW_NOTICE =
  'Dear Esteemed Customer, this is to notify you that there could be price review on every product listed above at any time unless payment is confirmed. This is necessary due to the prevailing market economy which has led to incessant increase on cost of goods.'

export function getPaymentTerms(turnaroundHours: number = 12): string[] {
  const hours = turnaroundHours > 0 ? turnaroundHours : 12
  return [
    '1. Advance payment: At least 50% of the total (see amount above) must be paid into any of the accounts listed before production can commence.',
    '2. Completion payment: The balance must be paid in full at the end of production; goods will not be released until full payment is confirmed.',
    `3. Turnaround: Goods will be processed and ready for delivery within ${hours} working hours after confirmation of full payment.`,
    '4. This proforma does not constitute a receipt. Present your transfer reference for a formal receipt after payment.',
  ]
}

export const THANK_YOU_TEXT = 'THANK YOU FOR YOUR BUSINESS!'
export const UNIT_GUIDE =
  'Unit guide: sqm = square metres | m = linear metres | pcs = pieces | pack | can | roll | lot = lump sum'
export const PROFORMA_DISCLAIMER =
  'Currency: Nigerian Naira (NGN).  |  This is a PROFORMA INVOICE (quotation estimate) — not a tax invoice, not a demand note, and not a receipt. A receipt is issued after payment is confirmed.'

export const VALID_CATEGORY_KEYS = [
  'stone-coated',
  'aluminium',
  'water-collector',
  'roof-paint',
  'alu-zinc',
] as const

export type CategoryKey = (typeof VALID_CATEGORY_KEYS)[number]

export function formatNaira(amount: number): string {
  const n = Number.isFinite(amount) ? Math.round(amount) : 0
  return '₦' + n.toLocaleString('en-NG')
}

export function formatNumber(amount: number): string {
  const n = Number.isFinite(amount) ? Math.round(amount) : 0
  return n.toLocaleString('en-NG')
}

export function formatDisplayDate(isoDate: string): string {
  if (!isoDate) return ''
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate)
  if (!m) return isoDate
  return `${m[3]}/${m[2]}/${m[1]}`
}

export function todayIsoDate(): string {
  // Africa/Lagos is UTC+1 year-round (no DST)
  const lagosNow = new Date(Date.now() + 60 * 60 * 1000)
  return lagosNow.toISOString().slice(0, 10)
}
