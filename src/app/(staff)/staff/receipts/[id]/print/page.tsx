import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/staff/auth'
import { getStaffDb } from '@/lib/staff/db'
import ReceiptPrintView from '@/components/staff/ReceiptPrintView'
import QRCode from 'qrcode'
import { buildVerifyUrl, isValidVerifyTokenFormat } from '@/lib/staff/verify'
import { receiptOut, type ReceiptRow } from '@/lib/staff/receipts'
import { loadReceiptAllocations } from '@/lib/staff/receipt-allocations'
import { buildReceiptPdfTitle } from '@/lib/staff/pdf-filename'
import { loadReceiptLinkedInvoices } from '@/lib/staff/pdf-filename-data'

export const dynamic = 'force-dynamic'

const DEFAULT_TITLE = 'Staff Proforma Invoice Portal — Ideal Roofing System'

// Server-rendered <title> = the PDF file name (e.g. Tommy-Tek_Receipt_Roof_Paint_10005), so browsers
// that read the initial title when saving as PDF already suggest the right name. Signed-in staff only.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>
}): Promise<Metadata> {
  try {
    const { id } = await params
    const db = await getStaffDb()
    const user = await getCurrentUser(db)
    if (!user) return { title: { absolute: DEFAULT_TITLE } }
    const row = await db
      .prepare('SELECT * FROM receipts WHERE id = ? OR receipt_number = ? LIMIT 1')
      .bind(id, id)
      .first<ReceiptRow>()
    if (!row) return { title: { absolute: DEFAULT_TITLE } }
    const allocations = await loadReceiptAllocations(db, row.id)
    const linked = await loadReceiptLinkedInvoices(db, row, allocations)
    return {
      title: {
        absolute: buildReceiptPdfTitle({ ...receiptOut(row), allocations, linked_invoices: linked }),
      },
    }
  } catch {
    return { title: { absolute: DEFAULT_TITLE } }
  }
}

export default async function StaffReceiptPrintPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const db = await getStaffDb()
  const user = await getCurrentUser(db)
  if (!user) {
    redirect('/staff/login/')
  }

  const row = await db
    .prepare('SELECT * FROM receipts WHERE id = ? OR receipt_number = ? LIMIT 1')
    .bind(id, id)
    .first<ReceiptRow>()

  if (!row) {
    notFound()
  }

  // Locally generated SVG QR code (no external QR image service), same as the Proforma Invoice
  let qrSvg: string | null = null
  if (isValidVerifyTokenFormat(row.verify_token)) {
    qrSvg = await QRCode.toString(buildVerifyUrl(row.verify_token), {
      type: 'svg',
      margin: 1,
      errorCorrectionLevel: 'M',
    })
  }

  const allocations = await loadReceiptAllocations(db, row.id)

  const linkedInvoices = await loadReceiptLinkedInvoices(db, row, allocations)

  return (
    <ReceiptPrintView
      receipt={{ ...receiptOut(row), allocations }}
      qrSvg={qrSvg}
      linkedInvoices={linkedInvoices}
    />
  )
}
