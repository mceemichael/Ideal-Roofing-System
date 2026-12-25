import type { Metadata } from 'next'
import { site } from './site'
import { imageSrc } from '../../sanity/image'

/**
 * Reproduces Rank Math's output exactly.
 *
 * Every default here was read off your live HTML. The robots directives in
 * particular (max-snippet:-1, max-image-preview:large, max-video-preview:-1)
 * are what currently allow Google to show full snippets and large image
 * thumbnails for your pages. Dropping them would visibly shrink your search
 * listings, which costs click-through even at unchanged rankings.
 */

export const DEFAULT_ROBOTS = {
  index: true,
  follow: true,
  googleBot: {
    index: true,
    follow: true,
    'max-snippet': -1,
    'max-image-preview': 'large' as const,
    'max-video-preview': -1,
  },
}

export const NOINDEX_ROBOTS = {
  index: false,
  follow: true,
  googleBot: { index: false, follow: true },
}

/**
 * Plain-text summary from a page's own Portable Text body, for pages with no
 * `seo.description` set in Sanity. Without this, `buildMetadata()`'s fallback
 * chain reaches all the way to `site.description` (the homepage's own
 * description) — every such page then shows the homepage's meta description
 * instead of anything about itself.
 */
export function excerptFromBody(body: any[] | null | undefined, maxLen = 155): string | undefined {
  if (!Array.isArray(body)) return undefined
  const text = body
    .filter((block) => block._type === 'block' && Array.isArray(block.children))
    .map((block) => block.children.map((c: any) => c.text || '').join(''))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!text) return undefined
  if (text.length <= maxLen) return text
  const truncated = text.slice(0, maxLen)
  const lastSpace = truncated.lastIndexOf(' ')
  return (lastSpace > 0 ? truncated.slice(0, lastSpace) : truncated) + '...'
}

export function absoluteUrl(path: string): string {
  const base = process.env.NEXT_PUBLIC_SITE_URL || site.url
  if (!path || path === '/') return base + '/'
  const clean = path.startsWith('/') ? path : '/' + path
  // Trailing slash everywhere, matching WordPress and next.config.mjs.
  return base + (clean.endsWith('/') ? clean : clean + '/')
}

/**
 * A canonical override from Sanity is only trusted when it is a real absolute
 * http(s) URL with a proper host name. Two WordPress imports carried Rank Math
 * values like "http://NINE%20FACTORS..." (a title, not a URL). Next resolved
 * those against the site URL, so the pages declared /http:/NINE%20.../ as
 * their canonical: a 404 page with a noindex tag. Anything malformed falls
 * back to the page's own URL.
 */
export function safeCanonical(value: string | null | undefined, path: string): string {
  const self = absoluteUrl(path)
  if (!value) return self
  try {
    const u = new URL(value.trim())
    if ((u.protocol === 'https:' || u.protocol === 'http:') && /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(u.hostname)) {
      return u.toString()
    }
  } catch {
    // fall through
  }
  return self
}

type SeoInput = {
  title?: string | null
  description?: string | null
  canonicalUrl?: string | null
  noIndex?: boolean | null
  ogImage?: any
} | null | undefined

type BuildMetadataArgs = {
  /** Path with leading and trailing slash, e.g. '/price-of-alu-zinc-in-lagos/' */
  path: string
  /** Fallback title if no SEO override exists. */
  title: string
  /** Fallback description. */
  description?: string | null
  /** The seo object from Sanity (imported from Rank Math). */
  seo?: SeoInput
  /** Featured / hero image, used for og:image when seo.ogImage is absent. */
  image?: any
  type?: 'website' | 'article'
  publishedTime?: string | null
  modifiedTime?: string | null
  authorName?: string | null
}

export function buildMetadata({
  path,
  title,
  description,
  seo,
  image,
  type = 'website',
  publishedTime,
  modifiedTime,
  authorName,
}: BuildMetadataArgs): Metadata {
  const finalTitle = seo?.title || title
  const finalDescription = seo?.description || description || site.description
  const canonical = safeCanonical(seo?.canonicalUrl, path)

  const ogImageUrl =
    imageSrc(seo?.ogImage, 1200) ||
    imageSrc(image, 1200) ||
    absoluteUrl(site.logo).replace(/\/$/, '')

  const metadata: Metadata = {
    title: finalTitle,
    description: finalDescription,
    alternates: { canonical },
    robots: seo?.noIndex ? NOINDEX_ROBOTS : DEFAULT_ROBOTS,
    openGraph: {
      type,
      url: canonical,
      title: finalTitle,
      description: finalDescription,
      siteName: site.name,
      locale: site.locale,
      images: ogImageUrl ? [{ url: ogImageUrl, alt: finalTitle }] : undefined,
      ...(type === 'article'
        ? {
            publishedTime: publishedTime || undefined,
            modifiedTime: modifiedTime || undefined,
            authors: authorName ? [authorName] : undefined,
          }
        : {}),
    },
    twitter: {
      card: 'summary_large_image',
      site: site.social.twitterHandle,
      creator: site.social.twitterHandle,
      title: finalTitle,
      description: finalDescription,
      images: ogImageUrl ? [ogImageUrl] : undefined,
    },
  }

  return metadata
}

/**
 * Paginated archives. Google no longer uses rel=prev/next as an indexing
 * signal, but page 2+ should still be self-canonical rather than pointing at
 * page 1 — pointing them all at page 1 hides those posts from the index.
 */
export function paginationMetadata(basePath: string, page: number): Metadata {
  return {
    alternates: {
      canonical:
        page <= 1 ? absoluteUrl(basePath) : absoluteUrl(basePath + 'page/' + page + '/'),
    },
  }
}
