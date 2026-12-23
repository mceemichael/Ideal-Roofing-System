import { notFound, redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/staff/auth'
import { getStaffDb } from '@/lib/staff/db'
import ReceiptPrintView from '@/components/staff/ReceiptPrintView'
import QRCode from 'qrcode'
import { buildVerifyUrl, isValidVerifyTokenFormat } from '@/lib/staff/verify'
import { receiptOut, type ReceiptRow } from '@/lib/staff/receipts'
import { loadReceiptAllocations } from '@/lib/staff/receipt-allocations'

export const dynamic = 'force-dynamic'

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

  return <ReceiptPrintView receipt={{ ...receiptOut(row), allocations }} qrSvg={qrSvg} />
}
