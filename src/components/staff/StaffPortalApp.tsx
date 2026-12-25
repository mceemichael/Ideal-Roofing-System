'use client'

import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { COMPANY } from '@/lib/staff/constants'
import type { CategoryRow, PriceItemRow, SafeStaffUser } from '@/lib/staff/db'
import NewInvoiceTab from './NewInvoiceTab'
import InvoiceHistoryTab from './InvoiceHistoryTab'
import DepositsTab from './DepositsTab'
import PriceListTab from './PriceListTab'
import UsersTab from './UsersTab'
import type { InvoiceDuplicateDraft } from '@/lib/staff/duplicate'

type TabKey = 'new' | 'history' | 'deposits' | 'prices' | 'users'

interface Props {
  initialUser: SafeStaffUser
}

export default function StaffPortalApp({ initialUser }: Props) {
  const router = useRouter()
  const [user] = useState<SafeStaffUser>(initialUser)
  const [activeTab, setActiveTab] = useState<TabKey>('new')
  const [categories, setCategories] = useState<CategoryRow[]>([])
  const [priceItems, setPriceItems] = useState<PriceItemRow[]>([])
  const [loadingRef, setLoadingRef] = useState(true)
  const [refreshKey, setRefreshKey] = useState(0)
  const [duplicateDraft, setDuplicateDraft] = useState<InvoiceDuplicateDraft | null>(null)
  // Bumped to force NewInvoiceTab to remount (fresh form) for each duplicate/clear
  const [newFormKey, setNewFormKey] = useState(0)

  // Change password modal
  const [pwOpen, setPwOpen] = useState(false)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [pwMsg, setPwMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  const loadReferenceData = useCallback(async () => {
    setLoadingRef(true)
    try {
      const [catRes, priceRes] = await Promise.all([
        fetch('/api/staff/categories/', { cache: 'no-store' }),
        fetch('/api/staff/prices/', { cache: 'no-store' }),
      ])
      if (catRes.ok) {
        const j = (await catRes.json()) as { categories?: CategoryRow[] }
        setCategories(j.categories || [])
      }
      if (priceRes.ok) {
        const j = (await priceRes.json()) as { items?: PriceItemRow[] }
        setPriceItems(j.items || [])
      }
    } finally {
      setLoadingRef(false)
    }
  }, [])

  useEffect(() => {
    loadReferenceData()
  }, [loadReferenceData])

  // Allow other portal pages (e.g. Sales) to link back to a specific tab: /staff/?tab=history
  useEffect(() => {
    if (typeof window === 'undefined') return
    const wanted = new URLSearchParams(window.location.search).get('tab')
    const allowed: TabKey[] = ['new', 'history', 'deposits', 'prices', ...(initialUser.role === 'admin' ? ['users' as const] : [])]
    if (wanted && (allowed as string[]).includes(wanted)) setActiveTab(wanted as TabKey)
  }, [initialUser.role])

  async function handleLogout() {
    await fetch('/api/staff/auth/logout/', { method: 'POST' })
    router.replace('/staff/login/')
    router.refresh()
  }

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault()
    setPwMsg(null)
    const res = await fetch('/api/staff/auth/change-password/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword, newPassword }),
    })
    const json = (await res.json()) as { ok?: boolean; error?: string }
    if (!res.ok) {
      setPwMsg({ type: 'err', text: json.error || 'Could not update password' })
      return
    }
    setCurrentPassword('')
    setNewPassword('')
    setPwMsg({ type: 'ok', text: 'Password updated successfully.' })
  }

  function handleDuplicate(draft: InvoiceDuplicateDraft) {
    setDuplicateDraft(draft)
    setNewFormKey((k) => k + 1)
    setActiveTab('new')
    if (typeof window !== 'undefined') window.scrollTo({ top: 0 })
  }

  function handleClearDuplicate() {
    setDuplicateDraft(null)
    setNewFormKey((k) => k + 1)
  }

  const tabs: Array<{ key: TabKey; label: string }> = [
    { key: 'new', label: 'New Invoice' },
    { key: 'history', label: 'Invoice History' },
    { key: 'deposits', label: 'Deposits' },
    { key: 'prices', label: 'Price List' },
    ...(user.role === 'admin' ? [{ key: 'users' as const, label: 'Users' }] : []),
  ]

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Top Bar */}
      <header className="bg-[#004aad] text-white shadow-sm">
        <div className="max-w-6xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={COMPANY.logoPath}
              alt="Ideal Roofing System"
              className="h-10 w-auto rounded-sm"
            />
            <div>
              <div className="font-bold text-sm sm:text-base leading-tight">
                Ideal Roofing System — Staff Portal
              </div>
              <div className="text-xs text-blue-100">
                Proforma Invoices &amp; Deposit Tracker
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 text-xs sm:text-sm">
            <span className="rounded-full bg-white/15 px-3 py-1 font-medium">
              {user.displayName}{' '}
              <span className="uppercase text-[11px] text-amber-200">({user.role})</span>
            </span>
            <button
              type="button"
              onClick={() => {
                setPwMsg(null)
                setPwOpen(true)
              }}
              className="rounded-md bg-white/10 hover:bg-white/20 px-2.5 py-1.5 text-xs font-medium"
            >
              Password
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-md bg-white text-[#004aad] hover:bg-blue-50 px-3 py-1.5 text-xs font-semibold"
            >
              Sign Out
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <nav className="bg-white border-b border-slate-200 text-slate-700">
          <div className="max-w-6xl mx-auto px-4 flex gap-1 overflow-x-auto">
            {tabs.map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  // Opening "New Invoice" from the tab bar starts a blank invoice
                  if (tab.key === 'new' && duplicateDraft) handleClearDuplicate()
                  setActiveTab(tab.key)
                }}
                className={
                  'px-4 py-3 text-sm font-semibold whitespace-nowrap border-b-2 transition ' +
                  (activeTab === tab.key
                    ? 'border-[#004aad] text-[#004aad]'
                    : 'border-transparent text-slate-600 hover:text-slate-900')
                }
              >
                {tab.label}
              </button>
            ))}
            <a
              href="/staff/sales/"
              className="px-4 py-3 text-sm font-semibold whitespace-nowrap border-b-2 border-transparent text-slate-600 hover:text-slate-900"
            >
              Sales
            </a>
            {user.role === 'admin' && (
              <a
                href="/staff/stock/"
                className="px-4 py-3 text-sm font-semibold whitespace-nowrap border-b-2 border-transparent text-slate-600 hover:text-slate-900"
              >
                Stock
              </a>
            )}
            <a
              href="/staff/stock-in/"
              className="px-4 py-3 text-sm font-semibold whitespace-nowrap border-b-2 border-transparent text-slate-600 hover:text-slate-900"
            >
              Stock-In
            </a>
            <a
              href="/staff/receipts/"
              className="px-4 py-3 text-sm font-semibold whitespace-nowrap border-b-2 border-transparent text-slate-600 hover:text-slate-900"
            >
              Receipts
            </a>
          </div>
        </nav>
      </header>

      {/* Main Content */}
      <main className="max-w-6xl w-full mx-auto px-4 py-6 flex-1">
        {loadingRef && categories.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-slate-500">
            Loading portal data…
          </div>
        ) : (
          <>
            {activeTab === 'new' && (
              <NewInvoiceTab
                key={newFormKey}
                user={user}
                duplicate={duplicateDraft}
                onClearDuplicate={handleClearDuplicate}
                categories={categories}
                priceItems={priceItems}
                onInvoiceCreated={() => {
                  setDuplicateDraft(null)
                  setRefreshKey((k) => k + 1)
                  loadReferenceData()
                }}
              />
            )}
            {activeTab === 'history' && (
              <InvoiceHistoryTab
                user={user}
                categories={categories}
                refreshKey={refreshKey}
                priceItems={priceItems}
                onDuplicate={handleDuplicate}
              />
            )}
            {activeTab === 'deposits' && <DepositsTab refreshKey={refreshKey} />}
            {activeTab === 'prices' && (
              <PriceListTab
                user={user}
                categories={categories}
                priceItems={priceItems}
                onPricesChanged={loadReferenceData}
              />
            )}
            {activeTab === 'users' && user.role === 'admin' && <UsersTab currentUser={user} />}
          </>
        )}
      </main>

      {/* Change Password Modal */}
      {pwOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleChangePassword}
            className="bg-white rounded-xl max-w-md w-full p-5 shadow-xl max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain space-y-4"
          >
            <h3 className="text-base font-bold text-slate-900">Change Your Password</h3>
            {pwMsg && (
              <div
                className={
                  'rounded-lg px-3 py-2 text-xs ' +
                  (pwMsg.type === 'ok'
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                    : 'bg-red-50 text-red-700 border border-red-200')
                }
              >
                {pwMsg.text}
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Current Password
              </label>
              <input
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                New Password (min 8 chars)
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPwOpen(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm"
              >
                Close
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#004aad] hover:bg-[#003b8a] text-white font-semibold px-4 py-2 text-sm"
              >
                Update Password
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
