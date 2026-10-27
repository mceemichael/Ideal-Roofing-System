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

export default {
  async fetch(req: Request, env: Env, ctx: unknown) {
    const url = new URL(req.url)
    const { pathname } = url
    // Match Vercel's domain redirect: www -> apex, 301, path + query kept.
    if (url.hostname === 'www.idealroofingsystem.com') {
      url.hostname = 'idealroofingsystem.com'
      url.protocol = 'https:'
      url.port = ''
      return Response.redirect(url.toString(), 301)
    }
    if (pathname.startsWith('/wp-content/uploads/') && /\.(mp4|webm|mov)$/i.test(pathname)) {
      return serveRange(req, env)
    }
    return (handler as any).fetch(req, env, ctx)
  },
}

// Re-export Durable Objects etc. that OpenNext may define.
// @ts-ignore
export * from './.open-next/worker.js'
