'use client'

import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { formatDisplayDate, formatNaira, todayIsoDate } from '@/lib/staff/constants'
import type { DepositRow, InvoiceRow } from '@/lib/staff/db'

interface Props {
  refreshKey: number
}

export default function DepositsTab({ refreshKey }: Props) {
  const [deposits, setDeposits] = useState<DepositRow[]>([])
  const [recentInvoices, setRecentInvoices] = useState<InvoiceRow[]>([])
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [error, setError] = useState<string | null>(null)

  // New deposit form state
  const [selectedInvoiceId, setSelectedInvoiceId] = useState('')
  const [depositDate, setDepositDate] = useState(todayIsoDate())
  const [clientName, setClientName] = useState('')
  const [invoiceNumberText, setInvoiceNumberText] = useState('N/A')
  const [totalCost, setTotalCost] = useState('')
  const [amountPaid, setAmountPaid] = useState('')
  const [deliveryStatus, setDeliveryStatus] = useState<'Not Delivered' | 'Delivered'>('Not Delivered')
  const [productOrItem, setProductOrItem] = useState('')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editPaid, setEditPaid] = useState('')
  const [editStatus, setEditStatus] = useState<'Delivered' | 'Not Delivered'>('Not Delivered')
  const [editNotes, setEditNotes] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const sp = new URLSearchParams()
      if (q.trim()) sp.set('q', q.trim())
      if (statusFilter) sp.set('status', statusFilter)
      const [depRes, invRes] = await Promise.all([
        fetch('/api/staff/deposits/?' + sp.toString(), { cache: 'no-store' }),
        fetch('/api/staff/invoices/?status=active&limit=100', { cache: 'no-store' }),
      ])
      const depJson = (await depRes.json()) as { deposits?: DepositRow[]; error?: string }
      const invJson = (await invRes.json()) as { invoices?: InvoiceRow[] }
      if (!depRes.ok) {
        setError(depJson.error || 'Failed to load deposits')
      } else {
        setDeposits(depJson.deposits || [])
      }
      if (invRes.ok) {
        setRecentInvoices(invJson.invoices || [])
      }
    } catch {
      setError('Network error loading deposits')
    } finally {
      setLoading(false)
    }
  }, [q, statusFilter])

  useEffect(() => {
    load()
  }, [load, refreshKey])

  function handleSelectInvoice(invId: string) {
    setSelectedInvoiceId(invId)
    if (!invId) {
      setInvoiceNumberText('N/A')
      return
    }
    const found = recentInvoices.find((i) => i.id === invId)
    if (found) {
      setClientName(found.customer_name)
      setInvoiceNumberText(String(found.invoice_number))
      setTotalCost(String(found.total_cost))
    }
  }

  async function handleAddDeposit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setSaving(true)
    try {
      const res = await fetch('/api/staff/deposits/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          depositDate,
          clientName,
          invoiceId: selectedInvoiceId || null,
          invoiceNumberText,
          totalCost: Number(totalCost) || 0,
          amountPaid: Number(amountPaid) || 0,
          deliveryStatus,
          productOrItem: productOrItem.trim() || null,
          notes,
        }),
      })
      const json = (await res.json()) as { deposit?: DepositRow; error?: string }
      if (!res.ok) {
        setError(json.error || 'Could not record deposit')
        setSaving(false)
        return
      }
      setSelectedInvoiceId('')
      setClientName('')
      setInvoiceNumberText('N/A')
      setTotalCost('')
      setAmountPaid('')
      setDeliveryStatus('Not Delivered')
      setProductOrItem('')
      setNotes('')
      setSaving(false)
      load()
    } catch {
      setError('Network error saving deposit')
      setSaving(false)
    }
  }

  async function handleSaveEdit(id: string) {
    setError(null)
    const res = await fetch('/api/staff/deposits/' + id + '/', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        amountPaid: Number(editPaid) || 0,
        deliveryStatus: editStatus,
        notes: editNotes,
      }),
    })
    const json = (await res.json()) as { deposit?: DepositRow; error?: string }
    if (!res.ok) {
      setError(json.error || 'Could not update deposit')
      return
    }
    setEditingId(null)
    load()
  }

  const previewBalance = Math.max(0, (Number(totalCost) || 0) - (Number(amountPaid) || 0))

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Record Deposit Form */}
      <form
        onSubmit={handleAddDeposit}
        className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 shadow-sm space-y-4"
      >
        <h2 className="text-sm font-bold uppercase tracking-wide text-slate-800 border-b border-slate-100 pb-2">
          Record Customer Deposit
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Link to Existing Invoice (optional — auto-fills client & total)
            </label>
            <select
              value={selectedInvoiceId}
              onChange={(e) => handleSelectInvoice(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
            >
              <option value="">Standalone deposit (no linked invoice)</option>
              {recentInvoices.map((inv) => (
                <option key={inv.id} value={inv.id}>
                  #{inv.invoice_number} — {inv.customer_name} ({formatNaira(inv.total_cost)})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Date</label>
            <input
              type="date"
              required
              value={depositDate}
              onChange={(e) => setDepositDate(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Client Name *</label>
            <input
              type="text"
              required
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Invoice #</label>
            <input
              type="text"
              value={invoiceNumberText}
              readOnly={Boolean(selectedInvoiceId)}
              onChange={(e) => setInvoiceNumberText(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Total Cost (₦) *</label>
            <input
              type="number"
              min="0"
              required
              readOnly={Boolean(selectedInvoiceId)}
              value={totalCost}
              onChange={(e) => setTotalCost(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Amount Paid (₦) *</label>
            <input
              type="number"
              min="0"
              required
              value={amountPaid}
              onChange={(e) => setAmountPaid(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Item / Product (optional)</label>
            <input
              type="text"
              value={productOrItem}
              onChange={(e) => setProductOrItem(e.target.value)}
              placeholder="e.g. Milano, Gutter"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Delivery Status</label>
            <select
              value={deliveryStatus}
              onChange={(e) =>
                setDeliveryStatus(e.target.value as 'Delivered' | 'Not Delivered')
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
            >
              <option value="Not Delivered">Not Delivered</option>
              <option value="Delivered">Delivered</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Notes (optional)</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Opay transfer ref"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex items-center justify-between gap-3">
            <div className="text-xs">
              <span className="text-slate-500 block">Balance:</span>
              <span className="text-sm font-bold text-slate-900 tabular-nums">
                {formatNaira(previewBalance)}
              </span>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#004aad] hover:bg-[#003b8a] text-white font-semibold px-4 py-2 text-sm disabled:opacity-60"
            >
              {saving ? 'Saving…' : 'Save Deposit'}
            </button>
          </div>
        </div>
      </form>

      {/* Filter & Deposits Table */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex flex-wrap gap-3 items-end">
        <div className="flex-1 min-w-[200px]">
          <label className="block text-xs font-medium text-slate-600 mb-1">
            Search Deposits (Client, Invoice #, Notes)
          </label>
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Delivery Status</label>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
          >
            <option value="">All</option>
            <option value="Not Delivered">Not Delivered</option>
            <option value="Delivered">Delivered</option>
          </select>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
        <table className="w-full text-sm border-collapse min-w-[780px]">
          <thead>
            <tr className="bg-slate-100 text-slate-700 text-xs uppercase">
              <th className="text-left p-3 border-b">Date</th>
              <th className="text-left p-3 border-b">Client Name</th>
              <th className="text-left p-3 border-b">Invoice #</th>
              <th className="text-right p-3 border-b">Total Cost</th>
              <th className="text-right p-3 border-b">Amount Paid</th>
              <th className="text-right p-3 border-b">Balance</th>
              <th className="text-center p-3 border-b">Delivery</th>
              <th className="text-right p-3 border-b">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={8} className="p-6 text-center text-slate-500">
                  Loading deposits…
                </td>
              </tr>
            ) : deposits.length === 0 ? (
              <tr>
                <td colSpan={8} className="p-6 text-center text-slate-500">
                  No deposit records yet.
                </td>
              </tr>
            ) : (
              deposits.map((dep) => {
                const isEditing = editingId === dep.id
                return (
                  <tr key={dep.id} className="hover:bg-slate-50">
                    <td className="p-3 text-slate-700">{formatDisplayDate(dep.deposit_date)}</td>
                    <td className="p-3">
                      <div className="font-medium text-slate-900">
                        {dep.client_name}
                        {dep.source === 'receipt' && (
                          <span className="ml-2 inline-block rounded-full bg-blue-100 text-blue-800 px-2 py-0.5 text-[10px] font-semibold uppercase align-middle">
                            E-Receipt
                          </span>
                        )}
                        {dep.source !== 'receipt' && dep.supply_status === 'Supplied' && (
                          <span className="ml-2 inline-block rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 text-[10px] font-semibold uppercase align-middle">
                            Supplied
                          </span>
                        )}
                        {dep.source !== 'receipt' && dep.supply_status !== 'Supplied' && (
                          <span className="ml-2 inline-block rounded-full bg-amber-100 text-amber-800 px-2 py-0.5 text-[10px] font-semibold uppercase align-middle">
                            Pending Supply
                          </span>
                        )}
                      </div>
                      {dep.product_or_item && !isEditing && (
                        <div className="text-xs font-medium text-slate-700">
                          {[dep.product_or_item, dep.colour, dep.grade].filter(Boolean).join(' · ')}
                          {dep.qty ? ` × ${dep.qty}` : ''}
                        </div>
                      )}
                      {dep.notes && !isEditing && (
                        <div className="text-xs text-slate-500">{dep.notes}</div>
                      )}
                      {isEditing && (
                        <input
                          type="text"
                          value={editNotes}
                          onChange={(e) => setEditNotes(e.target.value)}
                          placeholder="Notes"
                          className="mt-1 w-full rounded border border-slate-300 px-2 py-1 text-xs"
                        />
                      )}
                    </td>
                    <td className="p-3 tabular-nums text-slate-700">{dep.invoice_number_text}</td>
                    <td className="p-3 text-right tabular-nums">{formatNaira(dep.total_cost)}</td>
                    <td className="p-3 text-right tabular-nums">
                      {isEditing ? (
                        <input
                          type="number"
                          min="0"
                          value={editPaid}
                          onChange={(e) => setEditPaid(e.target.value)}
                          className="w-28 rounded border border-slate-300 px-2 py-1 text-right text-sm tabular-nums"
                        />
                      ) : (
                        formatNaira(dep.amount_paid)
                      )}
                    </td>
                    <td className="p-3 text-right font-bold tabular-nums text-slate-900">
                      {formatNaira(dep.balance_amount)}
                    </td>
                    <td className="p-3 text-center">
                      {isEditing ? (
                        <select
                          value={editStatus}
                          onChange={(e) =>
                            setEditStatus(e.target.value as 'Delivered' | 'Not Delivered')
                          }
                          className="rounded border border-slate-300 px-2 py-1 text-xs bg-white"
                        >
                          <option value="Not Delivered">Not Delivered</option>
                          <option value="Delivered">Delivered</option>
                        </select>
                      ) : dep.delivery_status === 'Delivered' ? (
                        <span className="inline-block rounded-full bg-emerald-100 text-emerald-800 px-2.5 py-0.5 text-xs font-semibold">
                          Delivered
                        </span>
                      ) : (
                        <span className="inline-block rounded-full bg-amber-100 text-amber-800 px-2.5 py-0.5 text-xs font-semibold">
                          Not Delivered
                        </span>
                      )}
                    </td>
                    <td className="p-3 text-right whitespace-nowrap">
                      {isEditing ? (
                        <div className="space-x-1">
                          <button
                            type="button"
                            onClick={() => handleSaveEdit(dep.id)}
                            className="rounded bg-[#004aad] text-white text-xs font-semibold px-2.5 py-1"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="rounded border border-slate-300 text-xs px-2 py-1"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="flex flex-wrap justify-end gap-1">
                          {dep.source !== 'receipt' && dep.supply_status !== 'Supplied' && (
                            <a
                              href={'/staff/sales/?fromDeposit=' + encodeURIComponent(dep.id)}
                              className="inline-block rounded bg-[#004aad] text-white hover:bg-[#003b8a] text-xs font-semibold px-2.5 py-1"
                            >
                              Mark Supplied → Record Sale
                            </a>
                          )}
                          {dep.amount_paid > 0 && (
                            <a
                              href={'/staff/receipts/?fromDeposit=' + encodeURIComponent(dep.id)}
                              className="inline-block rounded border border-emerald-500 text-emerald-700 hover:bg-emerald-50 text-xs font-semibold px-2.5 py-1"
                            >
                              Issue Receipt
                            </a>
                          )}
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(dep.id)
                            setEditPaid(String(dep.amount_paid))
                            setEditStatus(dep.delivery_status)
                            setEditNotes(dep.notes || '')
                          }}
                          className="rounded border border-slate-300 hover:bg-slate-100 text-xs font-medium px-2.5 py-1"
                        >
                          Update
                        </button>
                        </div>
                      )}
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
