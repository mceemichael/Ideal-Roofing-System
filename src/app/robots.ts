import type { MetadataRoute } from 'next'
import { headers } from 'next/headers'
import { site } from '@/lib/site'

export default async function robots(): Promise<MetadataRoute.Robots> {
  const base = process.env.NEXT_PUBLIC_SITE_URL || site.url

  // Belt and braces: preview deployments and private subdomains (such as
  // staff.idealroofingsystem.com) must never be indexed.
  const requestHost = (await headers()).get('host')
  let canonicalHost: string | null = null
  try {
    canonicalHost = new URL(base).hostname
  } catch {
    canonicalHost = null
  }

  if (
    process.env.VERCEL_ENV === 'preview' ||
    (canonicalHost && requestHost && requestHost !== canonicalHost)
  ) {
    return { rules: [{ userAgent: '*', disallow: '/' }] }
  }

  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        // Block private staff portal, API routes, studio, and query-string variants.
        disallow: ['/staff/', '/api/staff/', '/api/', '/studio/', '/verify/', '/*?s=', '/*?p=', '/*?page_id='],
      },
    ],
    sitemap: base + '/sitemap.xml',
    host: base,
  }
}
