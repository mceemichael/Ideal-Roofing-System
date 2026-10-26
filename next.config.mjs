import { redirects } from './src/lib/redirects.js'

/**
 * MEDIA_ORIGIN keeps every historical /wp-content/uploads/* URL alive after
 * cutover. Upload your WordPress uploads folder to Vercel Blob / Cloudflare R2
 * / S3 and point this at it. See MIGRATION-PLAN.md §3.
 *
 * Until it is set, uploads are proxied from the old WordPress host so nothing
 * 404s during the transition. Replace this before you decommission WP.
 */
// Uploads now ship as static assets in public/wp-content/uploads (served by
// the Worker itself). MEDIA_ORIGIN is optional: only set it to proxy to an
// external store. Never default to this site's own host (self-loop).
const MEDIA_ORIGIN = process.env.MEDIA_ORIGIN || ''

const STUDIO_URL =
  process.env.NEXT_PUBLIC_STUDIO_URL || 'https://ideal-roofing-system.sanity.studio'

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,

  /**
   * CRITICAL — DO NOT CHANGE.
   * WordPress serves every URL with a trailing slash. Turning this off would
   * make every indexed URL and every backlink point at a redirect, site-wide,
   * on the same day. This single line is the difference between a clean
   * migration and a months-long recovery.
   */
  trailingSlash: true,

  poweredByHeader: false,

  images: {
    formats: ['image/avif', 'image/webp'],
    remotePatterns: [
      { protocol: 'https', hostname: 'cdn.sanity.io' },
      { protocol: 'https', hostname: 'idealroofingsystem.com' },
      { protocol: 'https', hostname: 'secure.gravatar.com' },
      { protocol: 'https', hostname: 'i.ytimg.com' },
      ...(process.env.MEDIA_ORIGIN
        ? [
            {
              protocol: 'https',
              hostname: new URL(process.env.MEDIA_ORIGIN).hostname,
            },
          ]
        : []),
    ],
  },

  async redirects() {
    return [
      // Studio now lives on Sanity's free hosting so the Cloudflare Worker
      // stays under 3 MB. Temporary (307) so the old /studio bookmark works
      // without search engines treating it as a permanent move.
      { source: '/studio', destination: STUDIO_URL, permanent: false },
      { source: '/studio/:path*', destination: STUDIO_URL + '/:path*', permanent: false },
      ...redirects,
    ]
  },

  async rewrites() {
    // Legacy media URLs are served from public/wp-content/uploads.
    // Static files win over rewrites, so this only proxies files that are
    // NOT in public/ when MEDIA_ORIGIN is explicitly set.
    if (!MEDIA_ORIGIN) return []
    return {
      fallback: [
        {
          source: '/wp-content/uploads/:path*',
          destination: MEDIA_ORIGIN + '/wp-content/uploads/:path*',
        },
      ],
    }
  },

  async headers() {
    const headers = [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
        ],
      },
    ]

    // Never let a preview deployment get indexed. An indexed staging copy is a
    // duplicate-content problem that takes months to unwind.
    if (process.env.VERCEL_ENV === 'preview') {
      headers.push({
        source: '/:path*',
        headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }],
      })
    }

    return headers
  },
}

export default nextConfig
