// Custom entry: wraps the OpenNext worker. Workers static assets ignore
// HTTP Range, which Safari/iOS need to play <video>. For legacy upload
// videos we answer Range requests ourselves from the ASSETS binding.
// @ts-ignore built by `opennextjs-cloudflare build`
import { default as handler } from './.open-next/worker.js'

type Env = { ASSETS: { fetch: (r: Request | string) => Promise<Response> } }

async function serveRange(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url)
  const res = await env.ASSETS.fetch(new Request(url.toString(), { method: 'GET' }))
  if (!res.ok) return res
  const headers = new Headers(res.headers)
  headers.set('Accept-Ranges', 'bytes')
  headers.set('Cache-Control', 'public, max-age=31536000, immutable')
  const range = req.headers.get('range')
  const m = range && /^bytes=(\d*)-(\d*)$/.exec(range.trim())
  if (!m) {
    if (req.method === 'HEAD') return new Response(null, { status: 200, headers })
    return new Response(res.body, { status: 200, headers })
  }
  const buf = await res.arrayBuffer()
  const size = buf.byteLength
  let start = m[1] === '' ? Math.max(0, size - Number(m[2])) : Number(m[1])
  let end = m[1] !== '' && m[2] !== '' ? Math.min(Number(m[2]), size - 1) : size - 1
  if (m[1] === '' ) end = size - 1
  if (start >= size || start > end) {
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } })
  }
  headers.set('Content-Range', `bytes ${start}-${end}/${size}`)
  headers.set('Content-Length', String(end - start + 1))
  return new Response(req.method === 'HEAD' ? null : buf.slice(start, end + 1), { status: 206, headers })
}

/**
 * Edge page cache (Workers Free plan has a 10 ms CPU budget; a cold Next.js
 * render or an ISR regeneration costs 100-300 ms, which showed up as Error
 * 1102 for visitors). Successful GET pages are kept in the Cloudflare Cache API
 * and served without running Next.js at all. Entries are fresh for FRESH_SECS,
 * then served stale while one background refresh runs, up to MAX_SECS.
 */
const FRESH_SECS = 300
const MAX_SECS = 60 * 60 * 24
// Bump to invalidate every edge-cached page (e.g. after a layout change).
const EDGE_VERSION = 'v8'
const TS_HEADER = 'x-edge-cached-at'

function edgeCacheable(req: Request, url: URL): boolean {
  if (req.method !== 'GET') return false
  // Never edge-cache private staff portal requests or subdomain traffic.
  if (url.hostname === 'staff.idealroofingsystem.com') return false
  const p = url.pathname
  if (p === '/verify' || p.startsWith('/verify/')) return false
  if (p.startsWith('/staff') || p.startsWith('/api/') || p.startsWith('/studio') || p.startsWith('/_next/data/')) return false
  if (p.startsWith('/wp-content/uploads/')) return false
  if (req.headers.has('authorization') || req.headers.get('cookie')?.includes('irs_staff_session=')) return false
  // Next.js client navigation / prefetch (RSC) responses are different documents on the same URL.
  if (req.headers.has('rsc') || req.headers.has('next-router-prefetch') || req.headers.has('next-router-state-tree')) return false
  if (url.searchParams.has('_rsc')) return false
  return true
}

function edgeKey(req: Request, url: URL): Request {
  const accept = req.headers.get('accept') || ''
  // Refresh only the sitemap cache after the XML escaping repair.
  const cacheVersion = EDGE_VERSION + (url.pathname === '/sitemap.xml' ? ':xml-escaped-v1' : '') + (url.pathname === '/' ? ':homepage-folake-quote-v1' : '')
  const variant = cacheVersion + ':' + (p_isImage(url.pathname) ? (accept.includes('image/avif') ? 'avif' : accept.includes('image/webp') ? 'webp' : 'raw') : 'x')
  const k = new URL(url.toString())
  k.searchParams.set('__edge', variant)
  return new Request(k.toString(), { method: 'GET' })
}

function p_isImage(pathname: string) {
  return pathname.startsWith('/_next/image')
}

async function withEdgeCache(req: Request, env: Env, ctx: any): Promise<Response> {
  const url = new URL(req.url)
  if (!edgeCacheable(req, url)) return (handler as any).fetch(req, env, ctx)
  const cache = (caches as any).default as Cache
  const key = edgeKey(req, url)

  const refresh = async () => {
    const res: Response = await (handler as any).fetch(req, env, ctx)
    const cc = (res.headers.get('cache-control') || '').toLowerCase()
    if (res.status === 200 && !res.headers.has('set-cookie') && !cc.includes('no-store') && !cc.includes('private')) {
      const stored = new Response(res.clone().body, res)
      stored.headers.set(TS_HEADER, String(Date.now()))
      stored.headers.set('Cache-Control', `public, max-age=${MAX_SECS}`)
      stored.headers.delete('vary')
      stored.headers.delete('x-edge-cache')
      ctx.waitUntil(cache.put(key, stored).catch(() => {}))
    }
    return res
  }

  const hit = await cache.match(key)
  if (!hit) return refresh()

  const ageSecs = (Date.now() - Number(hit.headers.get(TS_HEADER) || 0)) / 1000
  const out = new Response(hit.body, hit)
  out.headers.delete(TS_HEADER)
  out.headers.set('Cache-Control', 'public, max-age=0, s-maxage=300, stale-while-revalidate=86400')
  if (p_isImage(url.pathname)) out.headers.set('Vary', 'Accept')
  if (ageSecs > FRESH_SECS) {
    out.headers.set('x-edge-cache', 'STALE')
    ctx.waitUntil(refresh().then((r: Response) => r.body?.cancel()).catch(() => {}))
  } else {
    out.headers.set('x-edge-cache', 'HIT')
  }
  return out
}

/**
 * One-off 301s for dead URLs Search Console keeps requesting (GSC 404 export,
 * 16 Nov 2026). Matched on the decoded path, trailing slash optional. Kept in
 * the Worker (not next.config redirects, which emit 308) so they answer with
 * a true 301 before the edge cache or Next.js run.
 */
const LEGACY_301: Array<{ test: (p: string) => boolean; to: string }> = [
  {
    // Old broken Sanity canonical: /http:/STONE-COATED VS METCOPPO ROOFS/
    test: (p) => /^\/https?:\/+stone-coated vs metcoppo roofs\/?$/i.test(p),
    to: '/stone-coated-vs-metrocopo/',
  },
  {
    test: (p) => /^\/price-of-stone-coated-gerard-in-lagos-2025\/shingle-stonecoat\/?$/.test(p),
    to: '/price-of-stone-coated-gerard-roof-in-lagos/',
  },
  // Prior-year price URLs. Handled here so the response is a true 301
  // (Next.js permanent redirects are 308) and lands directly on the
  // year-free URL, with no chain.
  {
    test: (p) => /^\/price-of-stone-coated-gerard-in-lagos-202[456]\/?$/.test(p),
    to: '/price-of-stone-coated-gerard-roof-in-lagos/',
  },
  {
    test: (p) => /^\/price-of-aluminium-roofing-sheets-in-202[56]\/?$/.test(p),
    to: '/price-of-aluminium-roofing-sheets/',
  },
  {
    test: (p) =>
      /^\/roofing-project-at-ifo-ogun-state-for-a-3-bedroom-flat-and-a-shop\/img-20220604-wa0020\/?$/.test(p),
    to: '/roofing-project-at-ifo-ogun-state-for-a-3-bedroom-flat-and-a-shop/',
  },
  {
    test: (p) => /^\/projects\/page\/2\/?$/.test(p),
    to: '/projects/',
  },
]

function legacyRedirect(url: URL): Response | null {
  let decoded = url.pathname
  try {
    decoded = decodeURIComponent(url.pathname)
  } catch {
    /* malformed escape: match on the raw path */
  }
  for (const r of LEGACY_301) {
    if (r.test(decoded)) return Response.redirect('https://idealroofingsystem.com' + r.to, 301)
  }
  return null
}

export default {
  async fetch(req: Request, env: Env, ctx: any) {
    const url = new URL(req.url)
    const { pathname } = url
    // Match Vercel's domain redirect: www -> apex, 301, path + query kept.
    if (url.hostname === 'www.idealroofingsystem.com') {
      url.hostname = 'idealroofingsystem.com'
      url.protocol = 'https:'
      url.port = ''
      return Response.redirect(url.toString(), 301)
    }
    const legacy = legacyRedirect(url)
    if (legacy) return legacy
    if (pathname.startsWith('/wp-content/uploads/') && /\.(mp4|webm|mov)$/i.test(pathname)) {
      return serveRange(req, env)
    }
    return withEdgeCache(req, env, ctx)
  },
}

// Re-export Durable Objects etc. that OpenNext may define.
// @ts-ignore
export * from './.open-next/worker.js'
