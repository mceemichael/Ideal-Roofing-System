import { requireStaffAuth, staffJson } from '@/lib/staff/auth'

export const dynamic = 'force-dynamic'

export async function GET() {
  const auth = await requireStaffAuth()
  if (auth.errorResponse) return auth.errorResponse
  return staffJson({ user: auth.user })
}
