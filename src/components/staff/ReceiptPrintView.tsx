'use client'

import Link from 'next/link'
import { useOnePagePrint } from '@/components/staff/useOnePagePrint'
import { applyPdfFilenameTitle, usePdfFilenameTitle } from '@/components/staff/usePdfFilenameTitle'
import { buildReceiptPdfTitle, type ReceiptLinkedInvoice } from '@/lib/staff/pdf-filename'
import { COMPANY, THANK_YOU_TEXT, formatDisplayDate } from '@/lib/staff/constants'
import { RECEIPT_NOTE_TEXT, type ReceiptOut } from '@/lib/staff/receipts'
import { displayPiNumbers } from '@/lib/staff/receipt-allocations'
import {
  RECEIPT_STAMP_DATE_SLOT,
  formatReceiptStampDate,
  receiptStampKeyForIssuer,
  shouldShowReceiptStamp,
} from '@/lib/staff/receipt-stamps'

interface Props {
  receipt: ReceiptOut
  /** Locally generated SVG QR code linking to the public verification page. */
  qrSvg?: string | null
  /** Proforma Invoices this receipt pays (own PI + allocations), used for the PDF file name. */
  linkedInvoices?: ReceiptLinkedInvoice[] | null
}

function naira2(amount: number | null | undefined): string {
  const n = Number(amount)
  const v = Number.isFinite(n) ? n : 0
  const hasKobo = Math.abs(v - Math.round(v)) > 0.004
  return (
    '₦' +
    v.toLocaleString('en-NG', {
      minimumFractionDigits: hasKobo ? 2 : 0,
      maximumFractionDigits: 2,
    })
  )
}

function qtyText(q: number | null): string {
  if (q === null || q === undefined) return '—'
  return Number(q).toLocaleString('en-NG', { maximumFractionDigits: 2 })
}

export default function ReceiptPrintView({ receipt, qrSvg = null, linkedInvoices = null }: Props) {
  const { wrapperRef, sheetRef, printNow } = useOnePagePrint<HTMLDivElement, HTMLElement>()
  // Suggested PDF file name, e.g. Tommy-Tek_Receipt_Roof_Paint_10005
  const pdfTitle = buildReceiptPdfTitle({ ...receipt, linked_invoices: linkedInvoices })
  usePdfFilenameTitle(pdfTitle)
  const voided = receipt.is_voided === 1
  const items = receipt.items || []
  const paid = receipt.payment_status === 'PAID'
  const showStamp = shouldShowReceiptStamp(receipt)
  const allocations = receipt.allocations ?? []
  const multiPi = allocations.length >= 2

  return (
    <div className="print-page-shell min-h-screen bg-slate-100 py-6 px-3 sm:px-6 print:bg-white print:p-0 print:min-h-0">
      {/* Top action bar (hidden in print/PDF) */}
      <div className="no-print max-w-[210mm] mx-auto mb-4 flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-lg px-4 py-3 shadow-sm">
        <div className="flex items-center gap-3">
          <Link
            href="/staff/receipts/"
            className="text-sm font-medium text-slate-700 hover:text-slate-900 border border-slate-300 rounded-md px-3 py-1.5"
          >
            ← Back to Receipts
          </Link>
          <span className="text-sm text-slate-600">
            Payment Receipt <strong>#{receipt.receipt_number}</strong>
            {voided && <span className="ml-2 text-red-600 font-bold">VOIDED</span>}
          </span>
        </div>
        <button
          type="button"
          onClick={() => {
            applyPdfFilenameTitle(pdfTitle)
            printNow()
          }}
          className="rounded-md bg-[#004aad] hover:bg-[#003b8a] text-white font-semibold text-sm px-4 py-2 shadow-sm"
        >
          Print / Save as PDF
        </button>
      </div>

      {/* A4 E-Receipt Sheet (same brand design as the A4 Proforma) */}
      <div ref={wrapperRef} className="print-fit-wrapper max-w-[210mm] mx-auto">
      <article ref={sheetRef} className="invoice-sheet relative bg-white shadow-lg border border-slate-300 px-6 py-5 sm:px-8 sm:py-6 text-[#111827]">
        {voided && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-10">
            <div className="border-8 border-red-600/40 text-red-600/35 text-7xl font-black tracking-widest uppercase px-8 py-4 -rotate-12">
              VOIDED
            </div>
          </div>
        )}

        {/* Header: official logo + company name and contact block */}
        <header className="flex items-center gap-5 bg-white pb-3 border-b border-slate-200">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={COMPANY.logoPath}
            alt="Ideal Roofing System — Your roof is our proof"
            className="h-24 w-auto shrink-0 object-contain"
          />
          <div className="flex-1 text-center text-black pr-4">
            <h1
              className="text-2xl sm:text-[26px] font-bold tracking-wide text-black leading-tight"
              style={{ fontFamily: '"Times New Roman", Times, Georgia, serif' }}
            >
              {COMPANY.name}
            </h1>
            <p className="text-xs sm:text-[13px] mt-0.5">{COMPANY.address}</p>
            <p className="text-[11px] sm:text-xs">{COMPANY.contactLine}</p>
            <p className="text-[11px] sm:text-xs font-semibold">{COMPANY.tin}</p>
          </div>
        </header>

        {/* Receipt title + status badge + date */}
        <div className="flex flex-wrap items-center justify-between mt-3 mb-3 gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-block bg-[#f2f2f2] text-[#bf8f00] text-xs sm:text-[13px] font-bold uppercase tracking-wider px-3 py-1">
              PAYMENT RECEIPT #{receipt.receipt_number}
            </span>
            {voided ? (
              <span className="inline-block bg-red-600 text-white text-xs font-extrabold uppercase tracking-wider px-3 py-1 rounded-sm">
                VOIDED
              </span>
            ) : (
              <span
                className="inline-block text-white text-xs font-extrabold uppercase tracking-wider px-3 py-1 rounded-sm"
                style={{ backgroundColor: paid ? '#15803d' : '#b45309' }}
              >
                {paid ? 'PAID' : 'PART PAID'}
              </span>
            )}
          </div>
          <div className="text-right text-xs sm:text-[13px] leading-snug">
            <span className="font-semibold text-slate-700">Receipt Date: </span>
            <span className="font-semibold text-slate-900">{formatDisplayDate(receipt.receipt_date)}</span>
          </div>
        </div>

        {voided && (
          <div className="mb-3 border-2 border-red-600 bg-red-50 text-red-700 font-extrabold text-center uppercase tracking-wider text-sm py-1.5">
            VOIDED RECEIPT — NOT VALID{receipt.void_reason ? ' (' + receipt.void_reason + ')' : ''}
          </div>
        )}

        {/* RECEIVED FROM & RECEIPT DETAILS */}
        <section className="grid grid-cols-2 gap-4 mb-4 text-xs sm:text-[13px]">
          <div>
            <div className="bg-[#f2f2f2] text-[#bf8f00] font-bold px-2.5 py-1 uppercase tracking-wide text-xs">
              RECEIVED FROM
            </div>
            <div className="px-2.5 py-2 space-y-0.5 min-h-[64px]">
              <p className="font-bold text-slate-900">{receipt.customer_name}</p>
              {receipt.customer_address && <p className="text-slate-800">{receipt.customer_address}</p>}
              {receipt.customer_phone && <p className="text-slate-800">Tel: {receipt.customer_phone}</p>}
            </div>
          </div>

          <div>
            <div className="bg-[#f2f2f2] text-[#bf8f00] font-bold px-2.5 py-1 uppercase tracking-wide text-xs">
              RECEIPT DETAILS
            </div>
            <div className="px-2.5 py-2 space-y-0.5 min-h-[64px]">
              <p>
                <span className="font-semibold">Receipt No:</span> #{receipt.receipt_number}
              </p>
              <p>
                <span className="font-semibold">Receipt Date:</span> {formatDisplayDate(receipt.receipt_date)}
              </p>
              {receipt.pi_number && (
                <p>
                  <span className="font-semibold">{multiPi ? 'Proforma Invoice Nos:' : 'Proforma Invoice No:'}</span>{' '}
                  {displayPiNumbers(receipt.pi_number)}
                </p>
              )}
              <p>
                <span className="font-semibold">Payment Method:</span> {receipt.payment_method}
              </p>
              {receipt.payment_reference && (
                <p>
                  <span className="font-semibold">Payment Ref:</span> {receipt.payment_reference}
                </p>
              )}
            </div>
          </div>
        </section>

        {/* PAYMENT SUMMARY */}
        <section className="mb-3">
          <div className="bg-[#DADADA] text-black font-bold text-center text-[12pt] tracking-wide px-2.5 py-1 mb-1">
            PAYMENT SUMMARY
          </div>
          <table className="invoice-items-table w-full table-fixed border-collapse border border-[#d1d5db] text-[10pt]">
            <colgroup>
              <col className="w-[48%]" />
              <col className="w-[12%]" />
              <col className="w-[10%]" />
              <col className="w-[14%]" />
              <col className="w-[16%]" />
            </colgroup>
            <thead>
              <tr className="bg-[#828288] text-white font-bold">
                <th className="border border-[#6b7280] px-2.5 py-1.5 text-left">Description</th>
                <th className="border border-[#6b7280] px-2 py-1.5 text-center">{items.length ? 'Quantity' : ''}</th>
                <th className="border border-[#6b7280] px-1.5 py-1.5 text-center">{items.length ? 'Unit' : ''}</th>
                <th className="border border-[#6b7280] px-2 py-1.5 text-right">{items.length ? 'Unit Price' : ''}</th>
                <th className="border border-[#6b7280] px-2.5 py-1.5 text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td colSpan={5} className="border border-[#d1d5db] px-2.5 py-1.5 font-semibold text-slate-900">
                  {receipt.description}
                </td>
              </tr>
              {items.map((item, idx) => (
                <tr key={idx}>
                  <td className="border border-[#d1d5db] px-2.5 py-1 pl-5 font-medium text-slate-900">{item.name}</td>
                  <td className="border border-[#d1d5db] px-2 py-1 text-center tabular-nums">{qtyText(item.qty)}</td>
                  <td className="border border-[#d1d5db] px-1.5 py-1 text-center text-slate-700 whitespace-nowrap">
                    {item.unit || '—'}
                  </td>
                  <td className="border border-[#d1d5db] px-2 py-1 text-right tabular-nums bg-[#f3f4f6] whitespace-nowrap">
                    {item.unitPrice === null ? '—' : naira2(item.unitPrice).replace('₦', '')}
                  </td>
                  <td className="border border-[#d1d5db] px-2.5 py-1 text-right tabular-nums font-medium bg-[#f3f4f6]">
                    {item.amount === null ? '—' : naira2(item.amount).replace('₦', '')}
                  </td>
                </tr>
              ))}
            </tbody>
            <tbody>
              <tr className="bg-slate-50">
                <td colSpan={4} className="border border-[#d1d5db] px-2.5 py-1 text-right font-semibold text-slate-700">
                  Total Order Amount
                </td>
                <td className="border border-[#d1d5db] px-2.5 py-1 text-right font-semibold tabular-nums bg-[#f3f4f6] whitespace-nowrap">
                  {naira2(receipt.total_order_amount)}
                </td>
              </tr>
              <tr className="bg-slate-50">
                <td colSpan={4} className="border border-[#d1d5db] px-2.5 py-1 text-right font-semibold text-slate-700">
                  Amount Paid (This Receipt)
                </td>
                <td className="border border-[#d1d5db] px-2.5 py-1 text-right font-semibold tabular-nums bg-[#f3f4f6] whitespace-nowrap">
                  {naira2(receipt.amount_paid_now)}
                </td>
              </tr>
              <tr className="bg-slate-50">
                <td colSpan={4} className="border border-[#d1d5db] px-2.5 py-1 text-right font-semibold text-slate-700">
                  Total Paid to Date
                </td>
                <td className="border border-[#d1d5db] px-2.5 py-1 text-right font-semibold tabular-nums bg-[#f3f4f6] whitespace-nowrap">
                  {naira2(receipt.total_paid_to_date)}
                </td>
              </tr>
              <tr className="bg-slate-50">
                <td colSpan={4} className="border border-[#d1d5db] px-2.5 py-1 text-right font-semibold text-slate-700">
                  Balance Remaining
                </td>
                <td
                  className={
                    'border border-[#d1d5db] px-2.5 py-1 text-right font-semibold tabular-nums bg-[#f3f4f6] whitespace-nowrap ' +
                    (receipt.balance_remaining > 0 ? 'text-red-700' : 'text-slate-900')
                  }
                >
                  {naira2(receipt.balance_remaining)}
                </td>
              </tr>
              <tr>
                <td
                  colSpan={4}
                  className="border border-[#bf8f00] bg-[#bf8f00] text-black font-extrabold px-3 py-2 text-right tracking-wide uppercase"
                >
                  AMOUNT RECEIVED
                </td>
                <td className="border border-[#d97736] bg-[#d97736] text-white font-extrabold px-3 py-2 text-right text-sm sm:text-base tabular-nums whitespace-nowrap">
                  {naira2(receipt.amount_paid_now)}
                </td>
              </tr>
            </tbody>
          </table>
        </section>

        {/* Payment allocation breakdown (combined receipts covering 2+ PIs only) */}
        {multiPi && (
          <section className="mb-3" data-testid="receipt-allocation-breakdown">
            <div className="bg-[#DADADA] text-black font-bold text-center text-[12pt] tracking-wide px-2.5 py-1 mb-1">
              PAYMENT ALLOCATION BREAKDOWN
            </div>
            <table className="invoice-items-table w-full table-fixed border-collapse border border-[#d1d5db] text-[10pt]">
              <colgroup>
                <col className="w-[16%]" />
                <col className="w-[24%]" />
                <col className="w-[20%]" />
                <col className="w-[22%]" />
                <col className="w-[18%]" />
              </colgroup>
              <thead>
                <tr className="bg-[#828288] text-white font-bold">
                  <th className="border border-[#6b7280] px-2 py-1 text-left">PI No</th>
                  <th className="border border-[#6b7280] px-2 py-1 text-left">Category</th>
                  <th className="border border-[#6b7280] px-2 py-1 text-right">PI Total</th>
                  <th className="border border-[#6b7280] px-2 py-1 text-right">Applied on This Receipt</th>
                  <th className="border border-[#6b7280] px-2 py-1 text-right">Remaining Balance</th>
                </tr>
              </thead>
              <tbody>
                {allocations.map((a) => (
                  <tr key={a.id || a.invoice_id}>
                    <td className="border border-[#d1d5db] px-2 py-1 font-semibold text-slate-900 whitespace-nowrap">#{a.pi_number}</td>
                    <td className="border border-[#d1d5db] px-2 py-1 text-slate-900">{a.category_name || '—'}</td>
                    <td className="border border-[#d1d5db] px-2 py-1 text-right tabular-nums whitespace-nowrap">{naira2(a.pi_total)}</td>
                    <td className="border border-[#d1d5db] px-2 py-1 text-right tabular-nums font-semibold bg-[#f3f4f6] whitespace-nowrap">
                      {naira2(a.amount_applied)}
                    </td>
                    <td
                      className={
                        'border border-[#d1d5db] px-2 py-1 text-right tabular-nums whitespace-nowrap ' +
                        (a.balance_after > 0 ? 'text-red-700' : 'text-slate-900')
                      }
                    >
                      {naira2(a.balance_after)}
                    </td>
                  </tr>
                ))}
                <tr className="bg-slate-50 font-bold">
                  <td colSpan={3} className="border border-[#d1d5db] px-2 py-1 text-right text-slate-700">
                    Total Applied (This Receipt)
                  </td>
                  <td className="border border-[#d1d5db] px-2 py-1 text-right tabular-nums bg-[#f3f4f6] whitespace-nowrap">
                    {naira2(allocations.reduce((s, a) => s + (Number(a.amount_applied) || 0), 0))}
                  </td>
                  <td className="border border-[#d1d5db] px-2 py-1 text-right tabular-nums bg-[#f3f4f6] whitespace-nowrap">
                    {naira2(allocations.reduce((s, a) => s + (Number(a.balance_after) || 0), 0))}
                  </td>
                </tr>
              </tbody>
            </table>
          </section>
        )}

        {/* Amount in words */}
        <div className="mb-3 px-0.5 text-xs sm:text-[13px]">
          <span className="font-bold text-slate-900">Amount in Words: </span>
          <span className="italic font-bold text-slate-900">{receipt.amount_in_words}</span>
        </div>

        {receipt.notes && (
          <div className="mb-3 px-0.5 text-[11px] sm:text-xs text-slate-800">
            <span className="font-semibold">Remarks: </span>
            {receipt.notes}
          </div>
        )}

        {/* Received by / Authorized signatory */}
        <section className="grid grid-cols-2 gap-8 mb-3 mt-4 text-xs sm:text-[13px]">
          <div>
            <div className="border-b border-slate-500 h-8 flex items-end pb-0.5 font-bold text-slate-950">
              {receipt.received_by}
            </div>
            <div className="mt-1 font-semibold text-slate-800">Received By</div>
          </div>
          <div>
            {showStamp ? (
              <ReceiptPaidStamp receipt={receipt} />
            ) : (
              <div className="border-b border-slate-500 h-8" />
            )}
            <div className="mt-1 font-semibold text-slate-800">Authorized Signatory (Signature &amp; Stamp)</div>
          </div>
        </section>

        {/* NOTE bar */}
        <section className="mb-3">
          <div className="bg-[#ffc000] text-black font-bold text-xs px-2.5 py-1 uppercase tracking-wide text-center">
            NOTE
          </div>
          <p className="px-2.5 py-1.5 text-[11px] sm:text-xs text-slate-900 text-center">{RECEIPT_NOTE_TEXT}</p>
        </section>

        {/* QR verification */}
        <div className="flex flex-wrap items-center justify-between text-[11px] sm:text-xs text-slate-800 pb-2 mb-1 gap-2">
          {qrSvg ? (
            <div className="flex items-center gap-2 shrink-0">
              <div
                className="w-[70px] h-[70px] [&>svg]:w-full [&>svg]:h-full"
                aria-label="QR code to verify this receipt"
                dangerouslySetInnerHTML={{ __html: qrSvg }}
              />
              <div className="leading-tight">
                <div className="font-bold text-slate-900">Scan to verify authenticity</div>
                <div className="text-[9px] text-slate-600 max-w-[150px] break-all">idealroofingsystem.com/verify</div>
              </div>
            </div>
          ) : (
            <span>Questions? Call or email using the contact details above.</span>
          )}
        </div>

        {/* THANK YOU banner */}
        <div className="bg-white text-[#2c2c2c] font-extrabold text-center text-xs sm:text-sm py-1.5 tracking-wider uppercase">
          {THANK_YOU_TEXT}
        </div>
      </article>
      </div>
    </div>
  )
}

/**
 * Company PAID stamp with the issuing staff member's signature, and the receipt date
 * written on the dotted line of the stamp's "Date" slot. Loaded from the authenticated
 * stamp route (never from public/).
 */
function ReceiptPaidStamp({ receipt }: { receipt: ReceiptOut }) {
  const key = receiptStampKeyForIssuer(receipt.created_by_username, receipt.received_by)
  const slot = RECEIPT_STAMP_DATE_SLOT[key]
  const dateText = formatReceiptStampDate(receipt.receipt_date)
  return (
    <div className="receipt-stamp relative w-full max-w-[230px] [container-type:inline-size]" style={{ aspectRatio: String(slot.aspect) }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`/api/staff/receipts/stamp/${key}/`}
        alt="Ideal Roofing Enterprise PAID stamp"
        className="absolute inset-0 h-full w-full object-contain"
      />
      <span
        className="absolute whitespace-nowrap text-center font-bold leading-none text-[#1d2a8f]"
        style={{
          left: `${slot.cx}%`,
          top: `${slot.cy}%`,
          transform: 'translate(-50%, -58%)',
          fontSize: "4.6cqw",
          letterSpacing: '0.02em',
        }}
      >
        {dateText}
      </span>
    </div>
  )
}
