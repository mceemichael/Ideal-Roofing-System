'use client'

import Link from 'next/link'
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
}

export default function InvoicePrintView({ invoice, items, category }: Props) {
  const paymentTerms = getPaymentTerms(category?.turnaround_hours ?? 12)
  const customerLocationLine = [invoice.customer_location, invoice.customer_state]
    .filter(Boolean)
    .join(', ')

  return (
    <div className="min-h-screen bg-slate-100 py-6 px-3 sm:px-6 print:bg-white print:p-0">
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
          onClick={() => window.print()}
          className="rounded-md bg-[#004aad] hover:bg-[#003b8a] text-white font-semibold text-sm px-4 py-2 shadow-sm"
        >
          Print / Save as PDF
        </button>
      </div>

      {/* A4 Proforma Invoice Sheet */}
      <article className="invoice-sheet relative max-w-[210mm] mx-auto bg-white shadow-lg border border-slate-300 px-6 py-5 sm:px-8 sm:py-6 text-[#111827]">
        {invoice.status === 'void' && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-10">
            <div className="border-8 border-red-600/40 text-red-600/35 text-7xl font-black tracking-widest uppercase px-8 py-4 -rotate-12">
              VOID
            </div>
          </div>
        )}

        {/* Header: Logo + Company Details */}
        <header className="flex items-start gap-4 border-b-2 border-[#004aad] pb-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={COMPANY.logoPath}
            alt="Ideal Roofing System"
            className="h-20 w-auto shrink-0 object-contain"
          />
          <div className="flex-1 text-center pr-6">
            <h1
              className="text-2xl sm:text-[26px] font-bold tracking-wide text-[#0f172a] leading-tight"
              style={{ fontFamily: 'Georgia, "Times New Roman", serif' }}
            >
              {COMPANY.name}
            </h1>
            <p className="text-xs sm:text-[13px] text-slate-800 mt-0.5">{COMPANY.address}</p>
            <p className="text-[11px] sm:text-xs text-slate-800">{COMPANY.contactLine}</p>
            <p className="text-[11px] sm:text-xs font-semibold text-slate-800">{COMPANY.tin}</p>
          </div>
        </header>

        {/* Proforma Title + Invoice # + Issue Date */}
        <div className="flex flex-wrap items-center justify-between mt-3 mb-3 gap-2">
          <div>
            <span className="inline-block bg-[#004aad] text-white text-xs font-bold uppercase tracking-wider px-3 py-1 rounded-sm">
              PROFORMA INVOICE
            </span>
            {invoice.status === 'void' && (
              <span className="ml-2 inline-block bg-red-600 text-white text-xs font-bold uppercase px-2 py-1 rounded-sm">
                VOIDED{invoice.void_reason ? ': ' + invoice.void_reason : ''}
              </span>
            )}
          </div>
          <div className="text-right text-xs sm:text-[13px] leading-snug">
            <div>
              <span className="font-semibold text-slate-700">Invoice #: </span>
              <span className="font-bold text-slate-900">{invoice.invoice_number}</span>
            </div>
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
          <div className="border border-slate-300">
            <div className="bg-[#EAB308] text-slate-950 font-bold px-2.5 py-1 uppercase tracking-wide text-xs">
              BILL TO
            </div>
            <div className="p-2.5 space-y-0.5 min-h-[76px]">
              <p className="font-bold text-slate-900">{invoice.customer_name}</p>
              {customerLocationLine && <p className="text-slate-800">{customerLocationLine}</p>}
              {invoice.customer_phone && <p className="text-slate-800">Tel: {invoice.customer_phone}</p>}
            </div>
          </div>

          <div className="border border-slate-300">
            <div className="bg-[#EAB308] text-slate-950 font-bold px-2.5 py-1 uppercase tracking-wide text-xs">
              FOR
            </div>
            <div className="p-2.5 space-y-0.5 min-h-[76px]">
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
          <table className="w-full border-collapse border border-slate-400 text-xs sm:text-[13px]">
            <thead>
              <tr className="bg-[#D1D5DB] text-slate-950 font-bold">
                <th className="border border-slate-400 px-2.5 py-1.5 text-left">ITEM</th>
                <th className="border border-slate-400 px-2 py-1.5 text-center w-20">Quantity</th>
                <th className="border border-slate-400 px-2 py-1.5 text-center w-20">UNIT</th>
                <th className="border border-slate-400 px-2.5 py-1.5 text-right w-28">UNIT PRICE</th>
                <th className="border border-slate-400 px-2.5 py-1.5 text-right w-32">AMOUNT</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id} className="even:bg-slate-50/50">
                  <td className="border border-slate-300 px-2.5 py-1.5 font-medium text-slate-900">
                    {item.item_name}
                  </td>
                  <td className="border border-slate-300 px-2 py-1.5 text-center tabular-nums">
                    {item.quantity}
                  </td>
                  <td className="border border-slate-300 px-2 py-1.5 text-center text-slate-700">
                    {item.unit || '—'}
                  </td>
                  <td className="border border-slate-300 px-2.5 py-1.5 text-right tabular-nums bg-amber-50/60">
                    {formatNumber(item.unit_price)}
                  </td>
                  <td className="border border-slate-300 px-2.5 py-1.5 text-right tabular-nums font-medium bg-amber-50/80">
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
                      className="border border-slate-400 px-2.5 py-1 text-right font-semibold text-slate-700"
                    >
                      SUBTOTAL
                    </td>
                    <td className="border border-slate-400 px-2.5 py-1 text-right font-semibold tabular-nums">
                      {formatNaira(invoice.subtotal)}
                    </td>
                  </tr>
                  <tr className="bg-slate-50">
                    <td
                      colSpan={4}
                      className="border border-slate-400 px-2.5 py-1 text-right font-semibold text-slate-700"
                    >
                      DISCOUNT
                      {invoice.discount_type === 'percent' ? ' (' + invoice.discount_value + '%)' : ''}
                    </td>
                    <td className="border border-slate-400 px-2.5 py-1 text-right font-semibold text-red-700 tabular-nums">
                      -{formatNaira(invoice.discount_amount)}
                    </td>
                  </tr>
                </>
              )}
              <tr>
                <td
                  colSpan={4}
                  className="border border-slate-500 bg-[#EAB308] text-slate-950 font-extrabold px-3 py-2 text-left tracking-wide uppercase"
                >
                  TOTAL COST
                </td>
                <td className="border border-slate-500 bg-[#EA580C] text-white font-extrabold px-3 py-2 text-right text-sm sm:text-base tabular-nums">
                  {formatNaira(invoice.total_cost)}
                </td>
              </tr>
            </tfoot>
          </table>
        </section>

        {/* Red italic price review notice */}
        <p className="text-[11px] italic text-red-700 leading-snug mb-3 px-0.5">
          {PRICE_REVIEW_NOTICE}
        </p>

        {/* MAKE ALL PAYMENTS TO: 3-column bank accounts bar */}
        <section className="border border-slate-400 mb-3">
          <div className="bg-[#EAB308] text-slate-950 font-bold text-xs px-2.5 py-1 uppercase tracking-wide text-center">
            MAKE ALL PAYMENTS TO:
          </div>
          <div className="grid grid-cols-3 divide-x divide-slate-300 text-center text-xs bg-slate-50">
            {BANK_ACCOUNTS.map((acct) => (
              <div key={acct.bank} className="px-2 py-2">
                <div className="font-bold text-slate-900">{acct.bank}</div>
                <div className="font-extrabold text-sm tracking-wide text-[#004aad] tabular-nums">
                  {acct.accountNumber}
                </div>
                <div className="text-[11px] text-slate-700">{acct.accountName}</div>
              </div>
            ))}
          </div>
        </section>

        {/* PAYMENT TERMS (with term #3 highlighted) */}
        <section className="border border-slate-400 mb-3">
          <div className="bg-[#EAB308] text-slate-950 font-bold text-xs px-2.5 py-1 uppercase tracking-wide">
            PAYMENT TERMS
          </div>
          <div className="p-2.5 space-y-1 text-[11px] sm:text-xs leading-snug text-slate-900">
            {paymentTerms.map((term, idx) => (
              <p
                key={idx}
                className={
                  idx === 2
                    ? 'bg-amber-100 border-l-4 border-[#EAB308] px-2 py-1 font-semibold text-slate-950'
                    : ''
                }
              >
                {term}
              </p>
            ))}
          </div>
        </section>

        {/* THANK YOU banner */}
        <div className="bg-[#EAB308] text-slate-950 font-extrabold text-center text-xs sm:text-sm py-1.5 tracking-wider uppercase mb-2">
          {THANK_YOU_TEXT}
        </div>

        {/* Contact + Prepared by */}
        <div className="flex flex-wrap items-center justify-between text-[11px] sm:text-xs text-slate-800 border-b border-slate-300 pb-2 mb-2 gap-2">
          <span>Questions? Call or email using the contact details above.</span>
          <span>
            <span className="font-semibold">Prepared by:</span>{' '}
            <span className="font-bold text-slate-950">{invoice.prepared_by}</span>
          </span>
        </div>

        {/* Unit guide & NGN proforma disclaimer */}
        <footer className="text-[10px] text-slate-600 leading-snug space-y-1">
          <p>{UNIT_GUIDE}</p>
          <p className="font-medium text-slate-700">{PROFORMA_DISCLAIMER}</p>
        </footer>
      </article>
    </div>
  )
}
