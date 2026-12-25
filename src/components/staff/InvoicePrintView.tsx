'use client'

import Link from 'next/link'
import { useOnePagePrint } from '@/components/staff/useOnePagePrint'
import { applyPdfFilenameTitle, usePdfFilenameTitle } from '@/components/staff/usePdfFilenameTitle'
import { buildInvoicePdfTitle } from '@/lib/staff/pdf-filename'
import {
  BANK_ACCOUNTS,
  COMPANY,
  PRICE_REVIEW_NOTICE,
  PROFORMA_DISCLAIMER,
  THANK_YOU_TEXT,
  UNIT_GUIDE,
  formatDisplayDate,
  formatNaira,
  formatNumber,
  getPaymentTerms,
} from '@/lib/staff/constants'
import type { CategoryRow, InvoiceItemRow, InvoiceRow } from '@/lib/staff/db'

interface Props {
  invoice: InvoiceRow
  items: InvoiceItemRow[]
  category: CategoryRow | null
  /** Locally generated SVG QR code linking to the public verification page. */
  qrSvg?: string | null
}

export default function InvoicePrintView({
  invoice,
  items,
  category,
  qrSvg = null,
}: Props) {
  const { wrapperRef, sheetRef, printNow } = useOnePagePrint<HTMLDivElement, HTMLElement>()
  // Suggested PDF file name, e.g. Ms Modupe_PI_Milano_38003
  const pdfTitle = buildInvoicePdfTitle({ ...invoice, items })
  usePdfFilenameTitle(pdfTitle)
  const paymentTerms = getPaymentTerms(category?.turnaround_hours ?? 12)
  const customerLocationLine = [invoice.customer_location, invoice.customer_state]
    .filter(Boolean)
    .join(', ')

  return (
    <div className="print-page-shell min-h-screen bg-slate-100 py-6 px-3 sm:px-6 print:bg-white print:p-0 print:min-h-0">
      {/* Top action bar (hidden in print/PDF) */}
      <div className="no-print max-w-[210mm] mx-auto mb-4 flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-lg px-4 py-3 shadow-sm">
        <div className="flex items-center gap-3">
          <Link
            href="/staff/"
            className="text-sm font-medium text-slate-700 hover:text-slate-900 border border-slate-300 rounded-md px-3 py-1.5"
          >
            ← Back to Portal
          </Link>
          <span className="text-sm text-slate-600">
            Proforma Invoice <strong>#{invoice.invoice_number}</strong> ({category?.label || invoice.category_key})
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

      {/* A4 Proforma Invoice Sheet */}
      <div ref={wrapperRef} className="print-fit-wrapper max-w-[210mm] mx-auto">
      <article ref={sheetRef} className="invoice-sheet relative bg-white shadow-lg border border-slate-300 px-6 py-5 sm:px-8 sm:py-6 text-[#111827]">
        {invoice.status === 'void' && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-10">
            <div className="border-8 border-red-600/40 text-red-600/35 text-7xl font-black tracking-widest uppercase px-8 py-4 -rotate-12">
              VOID
            </div>
          </div>
        )}

        {/* Header: white background, official logo + company name and contact block */}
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

        {/* Proforma Title + Invoice # + Issue Date */}
        <div className="flex flex-wrap items-center justify-between mt-3 mb-3 gap-2">
          <div>
            <span className="inline-block bg-[#f2f2f2] text-[#bf8f00] text-xs sm:text-[13px] font-bold uppercase tracking-wider px-3 py-1">
              PROFORMA INVOICE #{invoice.invoice_number}
            </span>
            {invoice.status === 'void' && (
              <span className="ml-2 inline-block bg-red-600 text-white text-xs font-bold uppercase px-2 py-1 rounded-sm">
                VOIDED{invoice.void_reason ? ': ' + invoice.void_reason : ''}
              </span>
            )}
          </div>
          <div className="text-right text-xs sm:text-[13px] leading-snug">
            <div>
              <span className="font-semibold text-slate-700">Issue Date: </span>
              <span className="font-semibold text-slate-900">
                {formatDisplayDate(invoice.issue_date)}
              </span>
            </div>
          </div>
        </div>

        {/* BILL TO & FOR two-column gold-banner section */}
        <section className="grid grid-cols-2 gap-4 mb-4 text-xs sm:text-[13px]">
          <div>
            <div className="bg-[#f2f2f2] text-[#bf8f00] font-bold px-2.5 py-1 uppercase tracking-wide text-xs">
              BILL TO
            </div>
            <div className="px-2.5 py-2 space-y-0.5 min-h-[64px]">
              <p className="font-bold text-slate-900">{invoice.customer_name}</p>
              {customerLocationLine && <p className="text-slate-800">{customerLocationLine}</p>}
              {invoice.customer_phone && <p className="text-slate-800">Tel: {invoice.customer_phone}</p>}
            </div>
          </div>

          <div>
            <div className="bg-[#f2f2f2] text-[#bf8f00] font-bold px-2.5 py-1 uppercase tracking-wide text-xs">
              FOR
            </div>
            <div className="px-2.5 py-2 space-y-0.5 min-h-[64px]">
              {invoice.service_desc && (
                <p>
                  <span className="font-semibold">Service:</span> {invoice.service_desc}
                </p>
              )}
              {invoice.gauge && (
                <p>
                  <span className="font-semibold">Gauge:</span> {invoice.gauge}
                </p>
              )}
              {invoice.further_specs && (
                <p>
                  <span className="font-semibold">Further Specifications:</span>{' '}
                  {invoice.further_specs}
                </p>
              )}
              {invoice.colour && (
                <p>
                  <span className="font-semibold">Colour:</span> {invoice.colour}
                </p>
              )}
            </div>
          </div>
        </section>

        {/* Line Items Table */}
        <section className="mb-3">
          <div className="bg-[#DADADA] text-black font-bold text-center text-[12pt] tracking-wide px-2.5 py-1 mb-1">
            ITEMS DESCRIPTION
          </div>
          <table className="invoice-items-table w-full table-fixed border-collapse border border-[#d1d5db] text-[10pt]">
            {/* Balanced column widths: Item 48%, Quantity 12%, Unit 10%, Unit Price 14%, Amount 16% */}
            <colgroup>
              <col className="w-[48%]" />
              <col className="w-[12%]" />
              <col className="w-[10%]" />
              <col className="w-[14%]" />
              <col className="w-[16%]" />
            </colgroup>
            <thead>
              <tr className="bg-[#828288] text-white font-bold">
                <th className="border border-[#6b7280] px-2.5 py-1.5 text-left">Item</th>
                <th className="border border-[#6b7280] px-2 py-1.5 text-center">Quantity</th>
                <th className="border border-[#6b7280] px-1.5 py-1.5 text-center">Unit</th>
                <th className="border border-[#6b7280] px-2 py-1.5 text-right">Unit Price</th>
                <th className="border border-[#6b7280] px-2.5 py-1.5 text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td className="border border-[#d1d5db] px-2.5 py-1.5 font-medium text-slate-900">
                    {item.item_name}
                  </td>
                  <td className="border border-[#d1d5db] px-2 py-1.5 text-center tabular-nums">
                    {item.quantity}
                  </td>
                  <td className="border border-[#d1d5db] px-1.5 py-1.5 text-center text-slate-700 whitespace-nowrap">
                    {item.unit || '—'}
                  </td>
                  <td className="border border-[#d1d5db] px-2 py-1.5 text-right tabular-nums bg-[#f3f4f6] whitespace-nowrap">
                    {formatNumber(item.unit_price)}
                  </td>
                  <td className="border border-[#d1d5db] px-2.5 py-1.5 text-right tabular-nums font-medium bg-[#f3f4f6]">
                    {formatNumber(item.amount)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              {invoice.discount_amount > 0 && (
                <>
                  <tr className="bg-slate-50">
                    <td
                      colSpan={4}
                      className="border border-[#d1d5db] px-2.5 py-1 text-right font-semibold text-slate-700"
                    >
                      SUBTOTAL
                    </td>
                    <td className="border border-[#d1d5db] px-2.5 py-1 text-right font-semibold tabular-nums bg-[#f3f4f6]">
                      {formatNaira(invoice.subtotal)}
                    </td>
                  </tr>
                  <tr className="bg-slate-50">
                    <td
                      colSpan={4}
                      className="border border-[#d1d5db] px-2.5 py-1 text-right font-semibold text-slate-700"
                    >
                      DISCOUNT
                      {invoice.discount_type === 'percent' ? ' (' + invoice.discount_value + '%)' : ''}
                    </td>
                    <td className="border border-[#d1d5db] px-2.5 py-1 text-right font-semibold text-red-700 tabular-nums bg-[#f3f4f6]">
                      -{formatNaira(invoice.discount_amount)}
                    </td>
                  </tr>
                </>
              )}
              <tr>
                <td
                  colSpan={4}
                  className="border border-[#bf8f00] bg-[#bf8f00] text-black font-extrabold px-3 py-2 text-right tracking-wide uppercase"
                >
                  TOTAL COST
                </td>
                <td className="border border-[#d97736] bg-[#d97736] text-white font-extrabold px-3 py-2 text-right text-sm sm:text-base tabular-nums">
                  {formatNaira(invoice.total_cost)}
                </td>
              </tr>
            </tfoot>
          </table>
        </section>

        {/* Red italic price review notice */}
        <p className="text-[11px] italic text-[#b91c1c] leading-snug mb-3 px-0.5">
          {PRICE_REVIEW_NOTICE}
        </p>

        {/* MAKE ALL PAYMENTS TO: 3-column bank accounts bar */}
        <section className="mb-3">
          <div className="bg-[#ffc000] text-black font-bold text-xs px-2.5 py-1 uppercase tracking-wide text-center">
            MAKE ALL PAYMENTS TO:
          </div>
          <div className="grid grid-cols-3 text-center text-xs bg-white">
            {BANK_ACCOUNTS.map((acct) => (
              <div key={acct.bank} className="px-2 py-2">
                <div className="font-bold text-slate-900">{acct.bank}</div>
                <div className="font-extrabold text-sm tracking-wide text-[#d6336c] tabular-nums">
                  {acct.accountNumber}
                </div>
                <div className="text-[11px] text-slate-700">{acct.accountName}</div>
              </div>
            ))}
          </div>
        </section>

        {/* PAYMENT TERMS (with term #3 highlighted) */}
        <section className="mb-3">
          <div className="bg-[#ffc000] text-black font-extrabold text-sm sm:text-base uppercase tracking-wide px-2.5 py-1 mb-1">
            PAYMENT TERMS
          </div>
          <div className="px-0.5 space-y-0.5 text-[11px] sm:text-xs leading-snug text-slate-900">
            {paymentTerms.map((term, idx) => (
              <p
                key={idx}
                className={
                  idx === 2
                    ? 'font-semibold text-slate-950'
                    : ''
                }
              >
                {term}
              </p>
            ))}
          </div>
        </section>

        {/* THANK YOU banner */}
        <div className="bg-white text-[#2c2c2c] font-extrabold text-center text-xs sm:text-sm py-1.5 tracking-wider uppercase mb-2">
          {THANK_YOU_TEXT}
        </div>

        {/* Contact + Prepared by (+ QR verification) */}
        <div className="flex flex-wrap items-center justify-between text-[11px] sm:text-xs text-slate-800 pb-2 mb-1 gap-2">
          {qrSvg && (
            <div className="flex items-center gap-2 shrink-0">
              <div
                className="w-[70px] h-[70px] [&>svg]:w-full [&>svg]:h-full"
                aria-label="QR code to verify this invoice"
                dangerouslySetInnerHTML={{ __html: qrSvg }}
              />
              <div className="leading-tight">
                <div className="font-bold text-slate-900">Scan to verify authenticity</div>
                <div className="text-[9px] text-slate-600 max-w-[150px] break-all">
                  idealroofingsystem.com/verify
                </div>
              </div>
            </div>
          )}
          {!qrSvg && <span>Questions? Call or email using the contact details above.</span>}
          <span className="ml-auto text-center">
            <span className="block text-[10px] text-slate-600">Prepared by:</span>
            <span className="mt-0.5 inline-block min-w-[140px] border border-slate-300 px-3 py-1 font-bold text-slate-950">{invoice.prepared_by}</span>
          </span>
        </div>

        {/* Unit guide & NGN proforma disclaimer */}
        <footer className="text-[10px] text-slate-600 leading-snug space-y-1">
          <p>{UNIT_GUIDE}</p>
          <p className="italic text-[#9f1239]">{PROFORMA_DISCLAIMER}</p>
        </footer>
      </article>
      </div>
    </div>
  )
}
