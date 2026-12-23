'use client'

import { useState, type FormEvent } from 'react'
import { formatNaira } from '@/lib/staff/constants'
import type { CategoryRow, PriceItemRow, SafeStaffUser } from '@/lib/staff/db'

interface Props {
  user: SafeStaffUser
  categories: CategoryRow[]
  priceItems: PriceItemRow[]
  onPricesChanged: () => void
}

export default function PriceListTab({
  user,
  categories,
  priceItems,
  onPricesChanged,
}: Props) {
  const isAdmin = user.role === 'admin'
  const [selectedCat, setSelectedCat] = useState(categories[0]?.key || 'stone-coated')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [editUnit, setEditUnit] = useState('')
  const [editPrice, setEditPrice] = useState('')

  // Add new item form (admin)
  const [newName, setNewName] = useState('')
  const [newUnit, setNewUnit] = useState('pcs')
  const [newPrice, setNewPrice] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const filtered = priceItems.filter((p) => p.category_key === selectedCat && p.active === 1)

  async function handleAdd(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setSaving(true)
    try {
      const res = await fetch('/api/staff/prices/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          categoryKey: selectedCat,
          name: newName,
          unit: newUnit,
          unitPrice: Number(newPrice),
        }),
      })
      const json = (await res.json()) as { error?: string }
      if (!res.ok) {
        setError(json.error || 'Could not add item')
        setSaving(false)
        return
      }
      setNewName('')
      setNewUnit('pcs')
      setNewPrice('')
      setSaving(false)
      onPricesChanged()
    } catch {
      setError('Network error')
      setSaving(false)
    }
  }

  async function handleSaveEdit(id: string) {
    setError(null)
    const res = await fetch('/api/staff/prices/' + id + '/', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: editName,
        unit: editUnit,
        unitPrice: Number(editPrice),
      }),
    })
    const json = (await res.json()) as { error?: string }
    if (!res.ok) {
      setError(json.error || 'Could not update item')
      return
    }
    setEditingId(null)
    onPricesChanged()
  }

  async function handleDeactivate(id: string) {
    setError(null)
    const res = await fetch('/api/staff/prices/' + id + '/', { method: 'DELETE' })
    if (!res.ok) {
      setError('Could not remove item')
      return
    }
    onPricesChanged()
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {categories.map((cat) => (
            <button
              key={cat.key}
              type="button"
              onClick={() => setSelectedCat(cat.key)}
              className={
                'rounded-lg px-3.5 py-2 text-sm font-semibold transition ' +
                (selectedCat === cat.key
                  ? 'bg-[#004aad] text-white'
                  : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-50')
              }
            >
              {cat.label}
            </button>
          ))}
        </div>
        <span className="text-xs text-slate-500">
          {isAdmin
            ? 'Admin mode: changes apply immediately to new invoices.'
            : 'Read-only selling price list (managed by Admin).'}
        </span>
      </div>

      {error && (
        <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {isAdmin && (
        <form
          onSubmit={handleAdd}
          className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex flex-wrap gap-3 items-end"
        >
          <div className="flex-1 min-w-[200px]">
            <label className="block text-xs font-medium text-slate-600 mb-1">New Item Name</label>
            <input
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. Stonetile Milano 0.55mm"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="w-28">
            <label className="block text-xs font-medium text-slate-600 mb-1">Unit</label>
            <input
              type="text"
              required
              value={newUnit}
              onChange={(e) => setNewUnit(e.target.value)}
              placeholder="sqm / pcs"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="w-36">
            <label className="block text-xs font-medium text-slate-600 mb-1">Selling Price (₦)</label>
            <input
              type="number"
              min="0"
              required
              value={newPrice}
              onChange={(e) => setNewPrice(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-[#004aad] hover:bg-[#003b8a] text-white font-semibold px-4 py-2 text-sm disabled:opacity-60"
          >
            {saving ? 'Adding…' : '+ Add Item'}
          </button>
        </form>
      )}

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
        <table className="w-full text-sm border-collapse min-w-[540px]">
          <thead>
            <tr className="bg-slate-100 text-slate-700 text-xs uppercase">
              <th className="text-left p-3 border-b">Item Name</th>
              <th className="text-center p-3 border-b w-28">Unit</th>
              <th className="text-right p-3 border-b w-40">Selling Price (₦)</th>
              {isAdmin && <th className="text-right p-3 border-b w-40">Actions</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.map((item) => {
              const isEditing = editingId === item.id
              return (
                <tr key={item.id} className="hover:bg-slate-50">
                  <td className="p-3 font-medium text-slate-900">
                    {isEditing ? (
                      <input
                        type="text"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="w-full rounded border border-slate-300 px-2 py-1 text-sm"
                      />
                    ) : (
                      item.name
                    )}
                  </td>
                  <td className="p-3 text-center text-slate-700">
                    {isEditing ? (
                      <input
                        type="text"
                        value={editUnit}
                        onChange={(e) => setEditUnit(e.target.value)}
                        className="w-20 rounded border border-slate-300 px-2 py-1 text-center text-sm"
                      />
                    ) : (
                      item.unit
                    )}
                  </td>
                  <td className="p-3 text-right font-semibold tabular-nums text-slate-900">
                    {isEditing ? (
                      <input
                        type="number"
                        min="0"
                        value={editPrice}
                        onChange={(e) => setEditPrice(e.target.value)}
                        className="w-32 rounded border border-slate-300 px-2 py-1 text-right text-sm tabular-nums"
                      />
                    ) : (
                      formatNaira(item.unit_price)
                    )}
                  </td>
                  {isAdmin && (
                    <td className="p-3 text-right whitespace-nowrap space-x-2">
                      {isEditing ? (
                        <>
                          <button
                            type="button"
                            onClick={() => handleSaveEdit(item.id)}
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
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(item.id)
                              setEditName(item.name)
                              setEditUnit(item.unit)
                              setEditPrice(String(item.unit_price))
                            }}
                            className="rounded border border-slate-300 hover:bg-slate-100 text-xs font-medium px-2.5 py-1"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeactivate(item.id)}
                            className="rounded border border-red-200 text-red-700 hover:bg-red-50 text-xs font-medium px-2.5 py-1"
                          >
                            Hide
                          </button>
                        </>
                      )}
                    </td>
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
