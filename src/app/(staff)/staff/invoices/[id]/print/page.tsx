import { notFound, redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/staff/auth'
import { getStaffDb, type CategoryRow, type InvoiceItemRow, type InvoiceRow } from '@/lib/staff/db'
import InvoicePrintView from '@/components/staff/InvoicePrintView'
import QRCode from 'qrcode'
import { buildVerifyUrl, isValidVerifyTokenFormat } from '@/lib/staff/verify'

export const dynamic = 'force-dynamic'

export default async function StaffInvoicePrintPage({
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

  const invoice = await db
    .prepare('SELECT * FROM invoices WHERE id = ? LIMIT 1')
    .bind(id)
    .first<InvoiceRow>()

  if (!invoice) {
    notFound()
  }

  const [itemsRes, category] = await Promise.all([
    db
      .prepare('SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY sort_order ASC')
      .bind(id)
      .all<InvoiceItemRow>(),
    db
      .prepare('SELECT * FROM categories WHERE key = ? LIMIT 1')
      .bind(invoice.category_key)
      .first<CategoryRow>(),
  ])

  // Locally generated SVG QR code (no external QR image service)
  let qrSvg: string | null = null
  let verifyUrl: string | null = null
  if (isValidVerifyTokenFormat(invoice.verify_token)) {
    verifyUrl = buildVerifyUrl(invoice.verify_token)
    qrSvg = await QRCode.toString(verifyUrl, {
      type: 'svg',
      margin: 1,
      errorCorrectionLevel: 'M',
    })
  }

  return (
    <InvoicePrintView
      invoice={invoice}
      items={itemsRes.results}
      category={category ?? null}
      qrSvg={qrSvg}
    />
  )
}
