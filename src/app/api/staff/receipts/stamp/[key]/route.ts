import { NextRequest, NextResponse } from 'next/server'
import { requireStaffAuth, staffJson } from '@/lib/staff/auth'
import { getReceiptStampPng, isReceiptStampKey } from '@/lib/staff/receipt-stamps'

export const dynamic = 'force-dynamic'

/**
 * Private company PAID stamp (+ staff signature) image for E-Receipts.
 * Only logged-in staff can load it; the images are bundled in server code and never placed in public/.
 */
export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ key: string }> }
) {
  const auth = await requireStaffAuth()
  if (auth.errorResponse) return auth.errorResponse
  const { key } = await context.params
  const k = String(key || '').toLowerCase()
  if (!isReceiptStampKey(k)) return staffJson({ error: 'Stamp not found' }, 404)

  const png = getReceiptStampPng(k)
  return new NextResponse(png as unknown as BodyInit, {
    status: 200,
    headers: {
      'Content-Type': 'image/png',
      'Content-Length': String(png.byteLength),
      'Cache-Control': 'private, max-age=3600',
      'X-Robots-Tag': 'noindex, nofollow',
    },
  })
}
