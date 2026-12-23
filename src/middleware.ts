import { NextResponse, type NextRequest } from 'next/server'

/**
 * Handles the URL shapes that cannot be expressed as static redirects in
 * next.config.mjs, because they depend on query strings or need a status code
 * other than 301. Also routes the private staff subdomain
 * (staff.idealroofingsystem.com) cleanly to /staff/... without affecting public SEO.
 */

const STAFF_HOST = 'staff.idealroofingsystem.com'

const GONE_PATHS = [
  '/wp-login.php',
  '/wp-register.php',
  '/xmlrpc.php',
  '/wp-cron.php',
  '/wp-config.php',
  '/wp-trackback.php',
  '/wp-comments-post.php',
]

const GONE_PREFIXES = ['/wp-admin', '/wp-content/cache', '/wp-content/mu-plugins']

function isNonCanonicalHost(req: NextRequest): boolean {
  const canonical = process.env.NEXT_PUBLIC_SITE_URL
  if (!canonical) return false
  try {
    return req.nextUrl.hostname !== new URL(canonical).hostname
  } catch {
    return false
  }
}

function isStaffHost(req: NextRequest): boolean {
  const hostHeader = (req.headers.get('host') || '').split(':')[0].toLowerCase()
  const urlHost = req.nextUrl.hostname.toLowerCase()
  return hostHeader === STAFF_HOST || urlHost === STAFF_HOST
}

export async function middleware(req: NextRequest) {
  const { pathname, searchParams } = req.nextUrl
  const staffHost = isStaffHost(req)
  const isStaffPath = pathname === '/staff' || pathname.startsWith('/staff/') || pathname.startsWith('/api/staff')

  const isVerifyPath = pathname === '/verify' || pathname.startsWith('/verify/')

  // ---- Private Staff Subdomain (staff.idealroofingsystem.com) ---------
  if (staffHost) {
    // Public invoice verification lives on the main domain only.
    if (isVerifyPath) {
      const target = new URL('https://idealroofingsystem.com' + (pathname.endsWith('/') ? pathname : pathname + '/'))
      return NextResponse.redirect(target, 302)
    }
    // Allow robots.txt, Next.js internals, API routes, and explicit /staff/* paths through directly.
    if (
      pathname === '/robots.txt' ||
      pathname.startsWith('/api/staff') ||
      pathname.startsWith('/_next/') ||
      pathname === '/staff' ||
      pathname.startsWith('/staff/')
    ) {
      const res = NextResponse.next()
      res.headers.set('X-Robots-Tag', 'noindex, nofollow')
      if (pathname !== '/robots.txt') {
        res.headers.set('Cache-Control', 'private, no-store')
      }
      return res
    }

    // Rewrite root and clean subpaths on staff.idealroofingsystem.com -> /staff/...
    const rewriteUrl = req.nextUrl.clone()
    rewriteUrl.pathname = pathname === '/' ? '/staff/' : '/staff' + pathname
    const res = NextResponse.rewrite(rewriteUrl)
    res.headers.set('X-Robots-Tag', 'noindex, nofollow')
    res.headers.set('Cache-Control', 'private, no-store')
    return res
  }

  // ---- Private /staff routes accessed directly on apex/preview host ---
  if (isStaffPath) {
    const res = NextResponse.next()
    res.headers.set('X-Robots-Tag', 'noindex, nofollow')
    res.headers.set('Cache-Control', 'private, no-store')
    return res
  }

  // ---- Public invoice verification pages (never indexed or cached) ----
  if (isVerifyPath) {
    const res = NextResponse.next()
    res.headers.set('X-Robots-Tag', 'noindex, nofollow')
    res.headers.set('Cache-Control', 'private, no-store')
    return res
  }

  const blockIndexing = isNonCanonicalHost(req)

  // ---- 410 Gone --------------------------------------------------------
  if (
    GONE_PATHS.includes(pathname) ||
    GONE_PREFIXES.some((p) => pathname.startsWith(p))
  ) {
    return new NextResponse('Gone', {
      status: 410,
      headers: {
        'Content-Type': 'text/plain',
        'X-Robots-Tag': 'noindex',
        'Cache-Control': 'public, max-age=86400',
      },
    })
  }

  // ---- Legacy numeric permalinks --------------------------------------
  const legacyId = searchParams.get('p') || searchParams.get('page_id')
  if (pathname === '/' && legacyId && /^\d+$/.test(legacyId)) {
    try {
      const projectId = process.env.NEXT_PUBLIC_SANITY_PROJECT_ID
      const dataset = process.env.NEXT_PUBLIC_SANITY_DATASET
      const apiVersion = process.env.NEXT_PUBLIC_SANITY_API_VERSION || '2024-10-01'

      if (projectId && dataset) {
        const query = encodeURIComponent(
          '*[(_type == "post" || _type == "page") && legacyId == ' +
            Number(legacyId) +
            '][0]{"slug": slug.current}'
        )
        const url =
          'https://' +
          projectId +
          '.apicdn.sanity.io/v' +
          apiVersion +
          '/data/query/' +
          dataset +
          '?query=' +
          query

        const res = await fetch(url, { next: { revalidate: 86400 } })
        if (res.ok) {
          const json = await res.json()
          const slug = json?.result?.slug
          if (slug) {
            return NextResponse.redirect(new URL('/' + slug + '/', req.url), 301)
          }
        }
      }
    } catch {
      // Fall through to the homepage rather than erroring.
    }
  }

  // ---- Legacy WordPress search ----------------------------------------
  if (pathname === '/' && searchParams.has('s')) {
    const term = searchParams.get('s') || ''
    const target = new URL('/search/', req.url)
    if (term) target.searchParams.set('q', term)
    return NextResponse.redirect(target, 301)
  }

  // ---- Strip WordPress tracking cruft ---------------------------------
  if (searchParams.has('replytocom') || searchParams.has('preview_id')) {
    const clean = req.nextUrl.clone()
    clean.search = ''
    return NextResponse.redirect(clean, 301)
  }

  const res = NextResponse.next()
  if (blockIndexing) {
    res.headers.set('X-Robots-Tag', 'noindex, nofollow')
  }
  return res
}

export const config = {
  matcher: [
    /*
     * Everything except Next.js internals and static files. Keeping the
     * matcher tight matters — middleware runs on every matched request and
     * you pay for the invocation.
     */
    '/((?!_next/static|_next/image|favicon.ico|.*\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|css|js|woff2?)$).*)',
  ],
}
