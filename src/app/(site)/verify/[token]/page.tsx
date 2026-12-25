import type { Metadata } from 'next'
import { getStaffDb } from '@/lib/staff/db'
import { displayPiNumbers, type ReceiptAllocationRow } from '@/lib/staff/receipt-allocations'
import {
  BANK_ACCOUNTS,
  COMPANY,
  formatDisplayDate,
  formatNaira,
} from '@/lib/staff/constants'
import {
  formatVoidedDate,
  getVerificationState,
  isValidVerifyTokenFormat,
} from '@/lib/staff/verify'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export const metadata: Metadata = {
  title: 'Verify Invoice or Receipt — Ideal Roofing System',
  description: 'Check whether a proforma invoice or payment receipt was issued by Ideal Roofing System.',
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: { index: false, follow: false, noimageindex: true },
  },
  alternates: { canonical: undefined },
}

/** Only public-safe columns are selected: no customer phone, no staff IDs, no list prices. */
interface PublicInvoice {
  invoice_number: number
  category_key: string
  category_label: string | null
  issue_date: string
  customer_name: string
  customer_location: string
  customer_state: string
  service_desc: string
  prepared_by: string
  total_cost: number
  status: 'active' | 'void'
  voided_at: string | null
}

const OFFICIAL_PHONE = '08059431517'
const OFFICIAL_EMAIL = 'info@idealroofingsystem.com'

async function loadInvoice(token: string): Promise<PublicInvoice | null> {
  if (!isValidVerifyTokenFormat(token)) return null
  try {
    const db = await getStaffDb()
    return await db
      .prepare(
        'SELECT i.invoice_number, i.category_key, c.label AS category_label, i.issue_date,' +
          ' i.customer_name, i.customer_location, i.customer_state, i.service_desc,' +
          ' i.prepared_by, i.total_cost, i.status, i.voided_at' +
          ' FROM invoices i LEFT JOIN categories c ON c.key = i.category_key' +
          ' WHERE i.verify_token = ? LIMIT 1'
      )
      .bind(token)
      .first<PublicInvoice>()
  } catch {
    return null
  }
}

/** Only public-safe receipt columns: no customer phone, no staff IDs, no internal links. */
interface PublicReceipt {
  id: string
  receipt_number: string
  receipt_date: string
  pi_number: string | null
  customer_name: string
  description: string
  total_order_amount: number
  amount_paid_now: number
  total_paid_to_date: number
  balance_remaining: number
  payment_method: string
  payment_status: 'PAID' | 'PART PAID'
  is_voided: number
  voided_at: string | null
  /** Multi-PI receipts: how the combined payment was split across the covered PIs. */
  allocations?: Array<Pick<ReceiptAllocationRow, 'pi_number' | 'category_name' | 'pi_total' | 'amount_applied' | 'balance_after'>>
}

async function loadReceipt(token: string): Promise<PublicReceipt | null> {
  if (!isValidVerifyTokenFormat(token)) return null
  try {
    const db = await getStaffDb()
    const row = await db
      .prepare(
        'SELECT id, receipt_number, receipt_date, pi_number, customer_name, description,' +
          ' total_order_amount, amount_paid_now, total_paid_to_date, balance_remaining,' +
          ' payment_method, payment_status, is_voided, voided_at' +
          ' FROM receipts WHERE verify_token = ? LIMIT 1'
      )
      .bind(token)
      .first<PublicReceipt>()
    if (row) {
      try {
        const allocs = await db
          .prepare(
            'SELECT pi_number, category_name, pi_total, amount_applied, balance_after FROM receipt_allocations WHERE receipt_id = ? ORDER BY sort_order ASC'
          )
          .bind(row.id)
          .all<Pick<ReceiptAllocationRow, 'pi_number' | 'category_name' | 'pi_total' | 'amount_applied' | 'balance_after'>>()
        row.allocations = allocs.results ?? []
      } catch {
        row.allocations = []
      }
    }
    return row
  } catch {
    return null
  }
}

function formatNairaExact(amount: number): string {
  const n = Number(amount)
  const v = Number.isFinite(n) ? n : 0
  const hasKobo = Math.abs(v - Math.round(v)) > 0.004
  return '₦' + v.toLocaleString('en-NG', { minimumFractionDigits: hasKobo ? 2 : 0, maximumFractionDigits: 2 })
}

function OfficialContact() {
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700 space-y-1">
      <div className="font-semibold text-slate-900">Official Ideal Roofing System contact</div>
      <div>
        Phone / WhatsApp:{' '}
        <a href={'tel:' + OFFICIAL_PHONE} className="font-semibold text-[#004aad]">
          {OFFICIAL_PHONE}
        </a>
      </div>
      <div>
        Email:{' '}
        <a href={'mailto:' + OFFICIAL_EMAIL} className="font-semibold text-[#004aad]">
          {OFFICIAL_EMAIL}
        </a>
      </div>
      <div>Address: 83 Dopemu Rd, Agege, Lagos</div>
    </div>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-wrap justify-between gap-2 border-b border-slate-100 py-2 text-sm">
      <span className="text-slate-600">{label}</span>
      <span className="font-semibold text-slate-900 text-right">{value}</span>
    </div>
  )
}

export default async function VerifyInvoicePage({
  params,
}: {
  params: Promise<{ token: string }>
}) {
  const { token: rawToken } = await params
  let token = rawToken
  try {
    token = decodeURIComponent(rawToken)
  } catch {
    /* keep raw */
  }
  token = token.trim().toLowerCase()

  const invoice = await loadInvoice(token)
  const state = getVerificationState(token, invoice)
  // Not an invoice: check whether the token belongs to an official payment receipt.
  const receipt = state === 'not_found' ? await loadReceipt(token) : null

  return (
    <div className="bg-slate-100 min-h-[60vh] py-8 px-4">
      <div className="max-w-2xl mx-auto bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        {/* Branded header */}
        <div className="bg-[#004aad] text-white px-5 py-4 flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={COMPANY.logoPath}
            alt="Ideal Roofing System"
            className="h-14 w-auto rounded-sm"
          />
          <div className="border-l border-white/30 pl-3">
            <div className="font-bold text-base sm:text-lg leading-tight tracking-wide">IDEAL ROOFING SYSTEM</div>
            <div className="text-xs sm:text-sm font-semibold text-blue-100">{receipt ? 'Payment Receipt Verification' : 'Proforma Invoice Verification'}</div>
          </div>
        </div>

        <div className="p-5 sm:p-6 space-y-5">
          {state === 'authentic' && invoice && (
            <>
              <div className="rounded-lg border-2 border-emerald-500 bg-emerald-50 px-4 py-4 text-center">
                <div className="text-xl sm:text-2xl font-extrabold text-emerald-700">
                  ✓ Verified Authentic — Ideal Roofing System
                </div>
                <div className="text-xs text-emerald-800 mt-1">
                  This proforma invoice was issued by Ideal Roofing System and is currently active.
                </div>
              </div>

              <div>
                <Row label="Invoice Number" value={'#' + invoice.invoice_number} />
                <Row label="Category" value={invoice.category_label || invoice.category_key} />
                <Row label="Issue Date" value={formatDisplayDate(invoice.issue_date)} />
                <Row label="Customer Name" value={invoice.customer_name} />
                {[invoice.customer_location, invoice.customer_state].filter(Boolean).length > 0 && (
                  <Row
                    label="Location / State"
                    value={[invoice.customer_location, invoice.customer_state]
                      .filter(Boolean)
                      .join(', ')}
                  />
                )}
                {invoice.service_desc && <Row label="Service" value={invoice.service_desc} />}
                <Row label="Total Amount (NGN)" value={formatNaira(invoice.total_cost)} />
                <Row label="Status" value="Active" />
                <Row label="Prepared By" value={invoice.prepared_by} />
              </div>

              <div className="rounded-lg border border-slate-300 overflow-hidden">
                <div className="bg-[#EAB308] text-slate-950 font-bold text-xs px-3 py-1.5 uppercase tracking-wide text-center">
                  Official payment accounts — Ideal Roofing Enterprise
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 text-center text-sm">
                  {BANK_ACCOUNTS.map((acct) => (
                    <div key={acct.bank} className="px-2 py-3">
                      <div className="font-bold text-slate-900">{acct.bank}</div>
                      <div className="font-extrabold text-base tracking-wide text-[#004aad] tabular-nums">
                        {acct.accountNumber}
                      </div>
                      <div className="text-xs text-slate-700">{acct.accountName}</div>
                    </div>
                  ))}
                </div>
              </div>
              <p className="text-xs text-slate-600">
                Only pay into the accounts listed above. If the bank details on your invoice differ,
                do not pay — contact us first.
              </p>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700 space-y-1">
                <div>
                  Phone / WhatsApp:{' '}
                  <a href={'tel:' + OFFICIAL_PHONE} className="font-semibold text-[#004aad]">
                    {OFFICIAL_PHONE}
                  </a>
                </div>
                <div>
                  Email:{' '}
                  <a href={'mailto:' + OFFICIAL_EMAIL} className="font-semibold text-[#004aad]">
                    {OFFICIAL_EMAIL}
                  </a>
                </div>
                <div>{COMPANY.address.replace(/^Address:\s*/, 'Address: ')}</div>
                <div>{COMPANY.tin}</div>
              </div>
            </>
          )}

          {state === 'void' && invoice && (
            <>
              <div className="rounded-lg border-2 border-red-600 bg-red-50 px-4 py-4 text-center">
                <div className="text-xl sm:text-2xl font-extrabold text-red-700">
                  VOIDED INVOICE — Do Not Pay
                </div>
                <div className="text-xs text-red-800 mt-1">
                  This invoice was issued by Ideal Roofing System but has since been voided.
                </div>
              </div>
              <div>
                <Row label="Invoice Number" value={'#' + invoice.invoice_number} />
                <Row label="Customer Name" value={invoice.customer_name} />
                <Row label="Original Total (NGN)" value={formatNaira(invoice.total_cost)} />
                {invoice.voided_at && (
                  <Row label="Voided Date" value={formatVoidedDate(invoice.voided_at)} />
                )}
                <Row label="Status" value="Voided" />
              </div>
              <p className="text-sm text-slate-700">
                Please call or WhatsApp{' '}
                <a href={'tel:' + OFFICIAL_PHONE} className="font-semibold text-[#004aad]">
                  {OFFICIAL_PHONE}
                </a>{' '}
                to request an updated proforma invoice.
              </p>
              <OfficialContact />
            </>
          )}

          {state === 'not_found' && receipt && (
                        <>
              {receipt.is_voided ? (
                <div className="rounded-lg border-2 border-red-600 bg-red-50 px-4 py-4 text-center">
                  <div className="text-xl sm:text-2xl font-extrabold text-red-700">VOIDED RECEIPT</div>
                  <div className="text-xs text-red-800 mt-1">
                    This receipt was issued by Ideal Roofing System but has since been voided.
                  </div>
                </div>
              ) : (
                <div className="rounded-lg border-2 border-emerald-500 bg-emerald-50 px-4 py-4 text-center">
                  <div className="text-xl sm:text-2xl font-extrabold text-emerald-700">
                    ✓ Verified Official Receipt
                  </div>
                  <div className="text-xs text-emerald-800 mt-1">
                    This payment receipt was issued by Ideal Roofing System.
                  </div>
                </div>
              )}

              <div>
                <Row label="Receipt Number" value={'#' + receipt.receipt_number} />
                <Row label="Receipt Date" value={formatDisplayDate(receipt.receipt_date)} />
                <Row label="Customer Name" value={receipt.customer_name} />
                {receipt.pi_number && (
                  <Row
                    label={(receipt.allocations?.length ?? 0) >= 2 ? 'Proforma Invoice Nos' : 'Proforma Invoice No'}
                    value={displayPiNumbers(receipt.pi_number)}
                  />
                )}
                {receipt.description && <Row label="Payment For" value={receipt.description} />}
                <Row label="Amount Paid (NGN)" value={formatNairaExact(receipt.amount_paid_now)} />
                <Row label="Total Order Amount (NGN)" value={formatNairaExact(receipt.total_order_amount)} />
                <Row label="Total Paid to Date (NGN)" value={formatNairaExact(receipt.total_paid_to_date)} />
                <Row label="Balance Remaining (NGN)" value={formatNairaExact(receipt.balance_remaining)} />
                <Row label="Payment Method" value={receipt.payment_method} />
                <Row
                  label="Payment Status"
                  value={receipt.is_voided ? 'Voided' : receipt.payment_status}
                />
                {receipt.is_voided && receipt.voided_at && (
                  <Row label="Voided Date" value={formatVoidedDate(receipt.voided_at)} />
                )}
              </div>

              {(receipt.allocations?.length ?? 0) >= 2 && (
                <div className="overflow-x-auto">
                  <div className="text-xs font-bold uppercase tracking-wide text-slate-600 mb-1">Payment Allocation Breakdown</div>
                  <table className="w-full text-xs sm:text-sm border border-slate-200">
                    <thead className="bg-slate-100 text-slate-700">
                      <tr>
                        <th className="px-2 py-1 text-left">PI #</th>
                        <th className="px-2 py-1 text-left">Category</th>
                        <th className="px-2 py-1 text-right">PI Total</th>
                        <th className="px-2 py-1 text-right">Applied</th>
                        <th className="px-2 py-1 text-right">Balance</th>
                      </tr>
                    </thead>
                    <tbody>
                      {receipt.allocations!.map((a) => (
                        <tr key={a.pi_number} className="border-t border-slate-200">
                          <td className="px-2 py-1 font-semibold">#{a.pi_number}</td>
                          <td className="px-2 py-1">{a.category_name || '—'}</td>
                          <td className="px-2 py-1 text-right tabular-nums">{formatNairaExact(a.pi_total)}</td>
                          <td className="px-2 py-1 text-right tabular-nums font-semibold">{formatNairaExact(a.amount_applied)}</td>
                          <td className="px-2 py-1 text-right tabular-nums">{formatNairaExact(a.balance_after)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {receipt.is_voided && (
                <p className="text-sm text-slate-700">
                  Please call or WhatsApp{' '}
                  <a href={'tel:' + OFFICIAL_PHONE} className="font-semibold text-[#004aad]">
                    {OFFICIAL_PHONE}
                  </a>{' '}
                  if you have any questions about this receipt.
                </p>
              )}
              <OfficialContact />
            </>
          )}

          {state === 'not_found' && !receipt && (
            <>
              <div className="rounded-lg border-2 border-amber-500 bg-amber-50 px-4 py-4 text-center">
                <div className="text-xl sm:text-2xl font-extrabold text-red-700">
                  Not Found
                </div>
                <div className="text-sm text-amber-900 mt-1">
                  This code does not match any official Ideal Roofing System invoice or receipt.
                </div>
              </div>
              <p className="text-sm text-slate-700">
                Please check that you scanned the QR code on an invoice or receipt from Ideal Roofing System.
                If you are unsure whether an invoice is genuine, contact us before making any
                payment.
              </p>
              <OfficialContact />
            </>
          )}
        </div>
      </div>
    </div>
  )
}
