'use client'

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { formatNaira, todayIsoDate } from '@/lib/staff/constants'
import type { CategoryRow, PriceItemRow, SafeStaffUser } from '@/lib/staff/db'
import type { DiscountType } from '@/lib/staff/math'
import type { InvoiceDuplicateDraft } from '@/lib/staff/duplicate'
import { handleEnterMovesToNextField } from '@/lib/staff/form-enter-nav'

interface LineDraft {
  localId: string
  isCustom: boolean
  priceItemId: string
  itemName: string
  quantity: string
  unit: string
  unitPrice: string
  /** Current master list price for price-list lines (used to flag negotiated rates). */
  listUnitPrice: string | null
}

interface Props {
  user: SafeStaffUser
  categories: CategoryRow[]
  priceItems: PriceItemRow[]
  onInvoiceCreated: () => void
  /** When set, the form is pre-filled as a copy of this invoice. */
  duplicate?: InvoiceDuplicateDraft | null
  /** Called when the user clears the duplicate banner (parent remounts a blank form). */
  onClearDuplicate?: () => void
}

function makeStandardLine(firstItem?: PriceItemRow): LineDraft {
  return {
    localId: crypto.randomUUID(),
    isCustom: false,
    priceItemId: firstItem?.id ?? '',
    itemName: firstItem?.name ?? '',
    quantity: '1',
    unit: firstItem?.unit ?? 'pcs',
    unitPrice: String(firstItem?.unit_price ?? 0),
    listUnitPrice: firstItem ? String(firstItem.unit_price) : null,
  }
}

function makeCustomLine(presetName = '', presetUnit = 'lot'): LineDraft {
  return {
    localId: crypto.randomUUID(),
    isCustom: true,
    priceItemId: '',
    itemName: presetName,
    quantity: '1',
    unit: presetUnit,
    unitPrice: '0',
    listUnitPrice: null,
  }
}

export default function NewInvoiceTab({
  user,
  categories,
  priceItems,
  onInvoiceCreated,
  duplicate = null,
  onClearDuplicate,
}: Props) {
  const router = useRouter()
  const [categoryKey, setCategoryKey] = useState(
    duplicate?.categoryKey || categories[0]?.key || 'stone-coated'
  )
  // Issue date is always today, even when duplicating an older invoice
  const [issueDate, setIssueDate] = useState(todayIsoDate())
  const [customerName, setCustomerName] = useState(duplicate?.customerName ?? '')
  const [customerLocation, setCustomerLocation] = useState(duplicate?.customerLocation ?? '')
  const [customerState, setCustomerState] = useState(duplicate ? duplicate.customerState : 'Lagos State')
  const [customerPhone, setCustomerPhone] = useState(duplicate?.customerPhone ?? '')
  const [serviceDesc, setServiceDesc] = useState(duplicate?.serviceDesc ?? '')
  const [gauge, setGauge] = useState(duplicate?.gauge ?? '')
  const [furtherSpecs, setFurtherSpecs] = useState(duplicate?.furtherSpecs ?? '')
  const [colour, setColour] = useState(duplicate?.colour ?? '')
  // Prepared By is always the currently signed-in user (editable as usual)
  const [preparedBy, setPreparedBy] = useState(user.displayName)
  const [discountType, setDiscountType] = useState<DiscountType>(duplicate?.discountType ?? 'none')
  const [discountValue, setDiscountValue] = useState(duplicate?.discountValue ?? '0')
  const [lines, setLines] = useState<LineDraft[]>(() =>
    duplicate
      ? duplicate.lines.map((l) => ({
          localId: crypto.randomUUID(),
          isCustom: l.isCustom,
          priceItemId: l.priceItemId,
          itemName: l.itemName,
          quantity: l.quantity,
          unit: l.unit,
          unitPrice: l.unitPrice,
          listUnitPrice: l.isCustom ? null : l.listUnitPrice,
        }))
      : []
  )
  // While the category is still the duplicated invoice's category, keep the copied
  // specs and lines instead of resetting to category defaults (safe under StrictMode).
  const duplicateCategoryRef = useRef<string | null>(duplicate?.categoryKey ?? null)
  const convertedCount = duplicate
    ? duplicate.lines.filter((l) => l.convertedFromInactivePriceItem).length
    : 0
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const currentCategory = useMemo(
    () => categories.find((c) => c.key === categoryKey) || categories[0],
    [categories, categoryKey]
  )

  const categoryPrices = useMemo(
    () => priceItems.filter((p) => p.category_key === categoryKey && p.active === 1),
    [priceItems, categoryKey]
  )

  // Apply category defaults & reset initial line when category changes
  useEffect(() => {
    if (!currentCategory) return
    if (duplicateCategoryRef.current && currentCategory.key === duplicateCategoryRef.current) return
    duplicateCategoryRef.current = null
    setServiceDesc(currentCategory.default_service || '')
    setGauge(currentCategory.default_gauge || '')
    setFurtherSpecs(currentCategory.default_specs || '')
    setColour(currentCategory.default_colour || '')
    setLines([
      categoryPrices[0] ? makeStandardLine(categoryPrices[0]) : makeCustomLine(),
    ])
  }, [currentCategory?.key]) // eslint-disable-line react-hooks/exhaustive-deps

  const preview = useMemo(() => {
    let subtotal = 0
    for (const line of lines) {
      const q = Number(line.quantity) || 0
      const p = Number(line.unitPrice) || 0
      if (q > 0 && p >= 0) {
        subtotal += Math.round(q * p)
      }
    }
    const dv = Math.max(0, Number(discountValue) || 0)
    let discountAmount = 0
    if (discountType === 'fixed') {
      discountAmount = Math.min(subtotal, Math.round(dv))
    } else if (discountType === 'percent') {
      discountAmount = Math.min(subtotal, Math.round((subtotal * Math.min(100, dv)) / 100))
    }
    const totalCost = Math.max(0, subtotal - discountAmount)
    return { subtotal, discountAmount, totalCost }
  }, [lines, discountType, discountValue])

  /** Current master list price for a price-list line, or null if not applicable. */
  function listPriceFor(line: LineDraft): number | null {
    if (line.isCustom) return null
    const current = categoryPrices.find((p) => p.id === line.priceItemId)
    if (current) return Number(current.unit_price)
    return line.listUnitPrice !== null && line.listUnitPrice !== '' ? Number(line.listUnitPrice) : null
  }

  function updateLine(localId: string, patch: Partial<LineDraft>) {
    setLines((prev) => prev.map((l) => (l.localId === localId ? { ...l, ...patch } : l)))
  }

  /**
   * Remove a line item. Removing the last remaining line resets it to a fresh
   * blank line so the form is never left without a row.
   */
  function removeLine(localId: string) {
    setLines((prev) => {
      const next = prev.filter((l) => l.localId !== localId)
      if (next.length > 0) return next
      return [categoryPrices[0] ? makeStandardLine(categoryPrices[0]) : makeCustomLine()]
    })
  }

  function handleSelectPriceItem(localId: string, priceItemId: string) {
    const found = categoryPrices.find((p) => p.id === priceItemId)
    if (!found) return
    updateLine(localId, {
      priceItemId: found.id,
      itemName: found.name,
      unit: found.unit,
      unitPrice: String(found.unit_price),
      listUnitPrice: String(found.unit_price),
      isCustom: false,
    })
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!customerName.trim()) {
      setError('Customer name is required')
      return
    }
    if (lines.length === 0) {
      setError('Add at least one line item')
      return
    }

    setSubmitting(true)
    try {
      const res = await fetch('/api/staff/invoices/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          categoryKey,
          issueDate,
          customerName,
          customerLocation,
          customerState,
          customerPhone,
          serviceDesc,
          gauge,
          furtherSpecs,
          colour,
          preparedBy,
          discountType,
          discountValue: Number(discountValue) || 0,
          items: lines.map((l) => ({
            priceItemId: l.isCustom ? null : l.priceItemId,
            itemName: l.itemName,
            quantity: Number(l.quantity),
            unit: l.unit,
            unitPrice: Number(l.unitPrice),
            isCustom: l.isCustom,
          })),
        }),
      })
      const json = (await res.json()) as {
        invoice?: { id: string; invoice_number: number }
        error?: string
      }
      if (!res.ok || !json.invoice) {
        setError(json.error || 'Could not save invoice')
        setSubmitting(false)
        return
      }
      onInvoiceCreated()
      router.push('/staff/invoices/' + json.invoice.id + '/print/')
    } catch {
      setError('Network error — please try again')
      setSubmitting(false)
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      onKeyDown={(e) => {
        handleEnterMovesToNextField(e)
      }}
      className="space-y-6"
    >
      {duplicate && (
        <div className="rounded-lg bg-amber-50 border border-amber-300 px-4 py-3 text-sm text-amber-900 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-semibold">
              Duplicated from Invoice #{duplicate.sourceInvoiceNumber} — review details and save to
              issue a new invoice number.
            </div>
            <div className="text-xs mt-0.5">
              The issue date is set to today. Price list items keep the rates agreed on the original
              invoice, and any difference from the current list price is shown under the rate.
              The original invoice is not changed.
              {convertedCount > 0 && (
                <>
                  {' '}
                  {convertedCount} item{convertedCount === 1 ? '' : 's'} from the original invoice{' '}
                  {convertedCount === 1 ? 'is' : 'are'} no longer on the active price list and{' '}
                  {convertedCount === 1 ? 'was' : 'were'} copied as custom line
                  {convertedCount === 1 ? '' : 's'} with the original price.
                </>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onClearDuplicate?.()}
            className="rounded-md border border-amber-400 bg-white hover:bg-amber-100 text-amber-900 text-xs font-semibold px-3 py-1.5"
          >
            Clear &amp; start blank invoice
          </button>
        </div>
      )}
      {error && (
        <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Category & Issue Date */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 shadow-sm">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1">
              Invoice Category
            </label>
            <select
              value={categoryKey}
              onChange={(e) => setCategoryKey(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium bg-white"
            >
              {categories.map((cat) => (
                <option key={cat.key} value={cat.key}>
                  {cat.label} (Next: #{cat.next_number})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1">
              Issue Date
            </label>
            <input
              type="date"
              required
              value={issueDate}
              onChange={(e) => setIssueDate(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1">
              Prepared By
            </label>
            <input
              type="text"
              required
              value={preparedBy}
              onChange={(e) => setPreparedBy(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>
      </div>

      {/* BILL TO & FOR */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 shadow-sm space-y-3">
          <h2 className="text-sm font-bold uppercase tracking-wide text-slate-800 border-b border-slate-100 pb-2">
            Bill To (Customer)
          </h2>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Customer Name *</label>
            <input
              type="text"
              required
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="e.g. Mr Adewale Ogunleye"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Location / Town</label>
              <input
                type="text"
                value={customerLocation}
                onChange={(e) => setCustomerLocation(e.target.value)}
                placeholder="e.g. Ijebu Ode, Lekki"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">State</label>
              <input
                type="text"
                value={customerState}
                onChange={(e) => setCustomerState(e.target.value)}
                placeholder="e.g. Lagos State"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Customer Phone (optional)</label>
            <input
              type="text"
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              placeholder="e.g. 080..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 shadow-sm space-y-3">
          <h2 className="text-sm font-bold uppercase tracking-wide text-slate-800 border-b border-slate-100 pb-2">
            For (Project Specifications)
          </h2>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Service</label>
            <input
              type="text"
              value={serviceDesc}
              onChange={(e) => setServiceDesc(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Gauge</label>
              <input
                type="text"
                value={gauge}
                onChange={(e) => setGauge(e.target.value)}
                placeholder="e.g. 0.55mm"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Colour</label>
              <input
                type="text"
                value={colour}
                onChange={(e) => setColour(e.target.value)}
                placeholder="e.g. Black, Wine Red"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Further Specifications</label>
            <input
              type="text"
              value={furtherSpecs}
              onChange={(e) => setFurtherSpecs(e.target.value)}
              placeholder="e.g. New Zealand Standard"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>
      </div>

      {/* Line Items */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h2 className="text-sm font-bold uppercase tracking-wide text-slate-800">Line Items</h2>
            <p className="text-xs text-slate-500">
              Standard items use locked selling prices. Add custom lines for Installation, Transportation, or special fees.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                setLines((prev) => [
                  ...prev,
                  categoryPrices[0] ? makeStandardLine(categoryPrices[0]) : makeCustomLine(),
                ])
              }
              className="rounded-lg bg-[#004aad] hover:bg-[#003b8a] text-white text-xs font-semibold px-3 py-1.5"
            >
              + Price List Item
            </button>
            <button
              type="button"
              onClick={() => setLines((prev) => [...prev, makeCustomLine('Installation', 'lot')])}
              className="rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold px-3 py-1.5"
            >
              + Installation
            </button>
            <button
              type="button"
              onClick={() => setLines((prev) => [...prev, makeCustomLine('Transportation', 'lot')])}
              className="rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold px-3 py-1.5"
            >
              + Transportation
            </button>
            <button
              type="button"
              onClick={() => setLines((prev) => [...prev, makeCustomLine('', 'lot')])}
              className="rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold px-3 py-1.5"
            >
              + Custom Line
            </button>
          </div>
        </div>

        {/* Mobile view (<640px): one card per line with a clearly visible Remove button */}
        <div className="sm:hidden space-y-3" data-testid="pi-lines-mobile">
          {lines.map((line, idx) => {
            const lineAmt = Math.round((Number(line.quantity) || 0) * (Number(line.unitPrice) || 0))
            const listPrice = listPriceFor(line)
            const enteredPrice = line.unitPrice.trim() === '' ? null : Math.round(Number(line.unitPrice))
            const negotiated =
              listPrice !== null && enteredPrice !== null && Number.isFinite(enteredPrice) && enteredPrice !== listPrice
            return (
              <div key={line.localId} className="rounded-lg border border-slate-200 bg-slate-50/60 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wide text-slate-600">Item {idx + 1}</span>
                  <button
                    type="button"
                    onClick={() => removeLine(line.localId)}
                    aria-label={'Remove item ' + (idx + 1)}
                    className="inline-flex items-center gap-1 rounded-md border border-red-300 bg-white px-3 py-2 text-xs font-semibold text-red-600 active:bg-red-50"
                  >
                    ✕ Remove
                  </button>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">Item</label>
                  {!line.isCustom && categoryPrices.length > 0 ? (
                    <select
                      value={line.priceItemId}
                      onChange={(e) => handleSelectPriceItem(line.localId, e.target.value)}
                      className="w-full rounded border border-slate-300 px-2 py-2 text-sm bg-white"
                    >
                      {categoryPrices.map((p) => (
                        <option key={p.id} value={p.id}>
                          {categoryKey === 'stone-coated' ? `${p.name} (${p.unit})` : `${p.name} — ${formatNaira(p.unit_price)}/${p.unit}`}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      required
                      placeholder="Custom item name (e.g. Installation)"
                      value={line.itemName}
                      onChange={(e) => updateLine(line.localId, { itemName: e.target.value })}
                      className="w-full rounded border border-amber-300 bg-amber-50/40 px-2 py-2 text-sm"
                    />
                  )}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">Qty</label>
                    <input
                      type="number"
                      step="any"
                      min="0.01"
                      required
                      value={line.quantity}
                      onChange={(e) => updateLine(line.localId, { quantity: e.target.value })}
                      className="w-full rounded border border-slate-300 px-2 py-2 text-center text-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">Unit</label>
                    <input
                      type="text"
                      value={line.unit}
                      readOnly={!line.isCustom}
                      onChange={(e) => updateLine(line.localId, { unit: e.target.value })}
                      className={
                        'w-full rounded border px-2 py-2 text-center text-sm ' +
                        (line.isCustom ? 'border-slate-300 bg-white' : 'border-slate-200 bg-slate-50 text-slate-600')
                      }
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">Unit Price (₦)</label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      required
                      value={line.unitPrice}
                      onChange={(e) => updateLine(line.localId, { unitPrice: e.target.value })}
                      className={
                        'w-full rounded border px-2 py-2 text-right text-sm tabular-nums bg-white ' +
                        (!line.isCustom && negotiated ? 'border-amber-400 ring-1 ring-amber-200' : 'border-slate-300')
                      }
                    />
                  </div>
                </div>
                {!line.isCustom && negotiated && listPrice !== null && (
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-amber-800">
                    <span className="rounded bg-amber-50 border border-amber-200 px-1.5 py-0.5 tabular-nums">
                      List: {formatNaira(listPrice)}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        updateLine(line.localId, { unitPrice: String(listPrice), listUnitPrice: String(listPrice) })
                      }
                      className="underline"
                    >
                      Reset
                    </button>
                  </div>
                )}
                <div className="flex items-center justify-between border-t border-slate-200 pt-2 text-sm">
                  <span className="text-xs text-slate-600">Amount</span>
                  <span className="font-semibold tabular-nums text-slate-900">{formatNaira(lineAmt)}</span>
                </div>
              </div>
            )
          })}
        </div>

        {/* Desktop / tablet view */}
        <div className="hidden sm:block overflow-x-auto">
          <table className="w-full text-sm border-collapse min-w-[680px]">
            <thead>
              <tr className="bg-slate-100 text-slate-700 text-xs uppercase">
                <th className="text-left p-2 border-b">Item</th>
                <th className="text-center p-2 border-b w-24">Qty</th>
                <th className="text-center p-2 border-b w-24">Unit</th>
                <th className="text-right p-2 border-b w-36">Unit Price (₦)</th>
                <th className="text-right p-2 border-b w-36">Amount (₦)</th>
                <th className="p-2 border-b w-12"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {lines.map((line) => {
                const lineAmt = Math.round((Number(line.quantity) || 0) * (Number(line.unitPrice) || 0))
                const listPrice = listPriceFor(line)
                const enteredPrice =
                  line.unitPrice.trim() === '' ? null : Math.round(Number(line.unitPrice))
                const negotiated =
                  listPrice !== null &&
                  enteredPrice !== null &&
                  Number.isFinite(enteredPrice) &&
                  enteredPrice !== listPrice
                const diff = negotiated && enteredPrice !== null && listPrice !== null ? enteredPrice - listPrice : 0
                return (
                  <tr key={line.localId}>
                    <td className="p-2">
                      {!line.isCustom && categoryPrices.length > 0 ? (
                        <select
                          value={line.priceItemId}
                          onChange={(e) => handleSelectPriceItem(line.localId, e.target.value)}
                          className="w-full rounded border border-slate-300 px-2 py-1.5 text-sm bg-white"
                        >
                          {categoryPrices.map((p) => (
                            <option key={p.id} value={p.id}>
                              {categoryKey === 'stone-coated' ? `${p.name} (${p.unit})` : `${p.name} — ${formatNaira(p.unit_price)}/${p.unit}`}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="text"
                          required
                          placeholder="Custom item name (e.g. Installation)"
                          value={line.itemName}
                          onChange={(e) => updateLine(line.localId, { itemName: e.target.value })}
                          className="w-full rounded border border-amber-300 bg-amber-50/40 px-2 py-1.5 text-sm"
                        />
                      )}
                    </td>
                    <td className="p-2">
                      <input
                        type="number"
                        step="any"
                        min="0.01"
                        required
                        value={line.quantity}
                        onChange={(e) => updateLine(line.localId, { quantity: e.target.value })}
                        className="w-full rounded border border-slate-300 px-2 py-1.5 text-center text-sm tabular-nums"
                      />
                    </td>
                    <td className="p-2">
                      <input
                        type="text"
                        value={line.unit}
                        readOnly={!line.isCustom}
                        onChange={(e) => updateLine(line.localId, { unit: e.target.value })}
                        className={
                          'w-full rounded border px-2 py-1.5 text-center text-sm ' +
                          (line.isCustom
                            ? 'border-slate-300 bg-white'
                            : 'border-slate-200 bg-slate-50 text-slate-600')
                        }
                      />
                    </td>
                    <td className="p-2">
                      <input
                        type="number"
                        min="0"
                        step="1"
                        required
                        value={line.unitPrice}
                        onChange={(e) => updateLine(line.localId, { unitPrice: e.target.value })}
                        title={
                          line.isCustom
                            ? undefined
                            : 'Edit to use a negotiated rate for this item on this invoice only'
                        }
                        className={
                          'w-full rounded border px-2 py-1.5 text-right text-sm tabular-nums bg-white ' +
                          (!line.isCustom && negotiated
                            ? 'border-amber-400 ring-1 ring-amber-200'
                            : 'border-slate-300')
                        }
                      />
                      {!line.isCustom && negotiated && listPrice !== null && (
                        <div className="mt-1 flex flex-wrap items-center justify-end gap-1 text-[11px] text-amber-800">
                          <span className="rounded bg-amber-50 border border-amber-200 px-1.5 py-0.5 tabular-nums">
                            List: {formatNaira(listPrice)} ({diff < 0 ? '-' : '+'}
                            {formatNaira(Math.abs(diff))}/unit)
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              updateLine(line.localId, {
                                unitPrice: String(listPrice),
                                listUnitPrice: String(listPrice),
                              })
                            }
                            className="underline hover:text-amber-950"
                          >
                            Reset
                          </button>
                        </div>
                      )}
                    </td>
                    <td className="p-2 text-right font-semibold tabular-nums text-slate-900">
                      {formatNaira(lineAmt)}
                    </td>
                    <td className="p-2 text-center">
                      <button
                        type="button"
                        onClick={() => removeLine(line.localId)}
                        title="Remove line"
                        aria-label="Remove line"
                        className="text-slate-400 hover:text-red-600 font-bold px-2 py-1"
                      >
                        ✕
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        {/* Discount & Totals Summary */}
        <div className="mt-4 pt-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Discount</label>
              <select
                value={discountType}
                onChange={(e) => setDiscountType(e.target.value as DiscountType)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                <option value="none">No Discount</option>
                <option value="fixed">Fixed Amount (₦)</option>
                <option value="percent">Percentage (%)</option>
              </select>
            </div>
            {discountType !== 'none' && (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  {discountType === 'fixed' ? 'Discount (₦)' : 'Discount (%)'}
                </label>
                <input
                  type="number"
                  min="0"
                  max={discountType === 'percent' ? 100 : undefined}
                  step="any"
                  value={discountValue}
                  onChange={(e) => setDiscountValue(e.target.value)}
                  className="w-36 rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                />
              </div>
            )}
          </div>

          <div className="sm:text-right space-y-1 min-w-[240px]">
            <div className="flex justify-between sm:justify-end gap-6 text-sm text-slate-600">
              <span>Subtotal:</span>
              <span className="font-medium tabular-nums">{formatNaira(preview.subtotal)}</span>
            </div>
            {preview.discountAmount > 0 && (
              <div className="flex justify-between sm:justify-end gap-6 text-sm text-red-600">
                <span>Discount:</span>
                <span className="font-medium tabular-nums">-{formatNaira(preview.discountAmount)}</span>
              </div>
            )}
            <div className="flex justify-between sm:justify-end gap-6 text-lg font-extrabold text-slate-950 pt-1 border-t border-slate-200">
              <span>TOTAL COST:</span>
              <span className="tabular-nums text-[#004aad]">{formatNaira(preview.totalCost)}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={submitting}
          className="rounded-lg bg-[#004aad] hover:bg-[#003b8a] text-white font-semibold px-6 py-3 text-sm shadow-sm transition disabled:opacity-60"
        >
          {submitting ? 'Saving & Assigning Invoice #…' : 'Save Invoice & Open A4 PDF'}
        </button>
      </div>
    </form>
  )
}
