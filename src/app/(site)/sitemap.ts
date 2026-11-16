import type { MetadataRoute } from 'next'
import { site } from '@/lib/site'
import { absoluteUrl } from '@/lib/seo'
import { escapeSitemapXmlText } from '@/lib/sitemap-xml'
import { imageSrc } from '../../../sanity/image'
import { sanityFetch } from '../../../sanity/client'
import { sitemapQuery, sitemapMediaQuery } from '../../../sanity/queries'

/**
 * Replaces Rank Math's /sitemap_index.xml.
 *
 * Rank Math split the sitemap across eight files (post, page, category, tag,
 * attachment, news, video, local). One file is simpler and well within
 * Google's 50,000-URL limit at your ~115 URLs. Every old path 301s here (see
 * redirects.js) so Search Console follows along without losing its submission
 * history.
 *
 * Three deliberate choices:
 *
 * - `lastModified` uses the ORIGINAL WordPress dates, not the build date. If
 *   every lastmod became today, Google would read it as a simultaneous rewrite
 *   of the whole site. Honest dates get honest crawl behaviour.
 *
 * - Image entries are included, matching what the Rank Math image sitemap did.
 *   Your images rank in Google Images and that traffic is worth keeping.
 *
 * - Video entries are included for posts with a video, replacing the old
 *   video-sitemap.xml.
 */

export const revalidate = 3600

type SitemapData = {
  posts: Array<{ slug: string; updatedAt?: string; publishedAt?: string }>
  pages: Array<{ slug: string; updatedAt?: string }>
  categories: Array<{ slug: string; updatedAt?: string }>
  tags: Array<{ slug: string; updatedAt?: string }>
  authors: Array<{ slug: string }>
}

type MediaImage = { asset?: unknown; legacyUrl?: string; alt?: string }
type MediaData = {
  posts: Array<{
    slug: string
    title?: string
    excerpt?: string
    videoUrl?: string
    publishedAt?: string
    images?: MediaImage[]
  }>
  pages: Array<{ slug: string; images?: MediaImage[] }>
}

// Price-list pages are the most important pages on the site (owner, 16 Nov
// 2026): every one is listed at priority 1.0, weekly. Includes the two
// category-archive price lists.
const PRICELIST_SLUGS = new Set([
  'pricelist',
  'stone-coated-pricelist',
  'aluminium-pricelist',
  'price-of-stone-coated-gerard-in-lagos-2025',
  'price-of-aluminium-roofing-sheets-in-2026',
  'price-of-alu-zinc-in-lagos',
  'price-of-pvc-rain-gutter-water-collector',
  'ideal-roof-paint-price-list',
  'aluminium-roofing-sheets-types-grades-price',
])

// Other commercial tools that change often.
const HIGH_PRIORITY = new Set(['roof-area-calculator'])

function prio(slug: string, fallback: number): number {
  return PRICELIST_SLUGS.has(slug) ? 1.0 : HIGH_PRIORITY.has(slug) ? 0.9 : fallback
}
function freq(slug: string, fallback: 'weekly' | 'monthly'): 'weekly' | 'monthly' {
  return PRICELIST_SLUGS.has(slug) || HIGH_PRIORITY.has(slug) ? 'weekly' : fallback
}

// Category archives that are real price-list pages (not thin listings).
const MONEY_CATEGORY_SLUGS = new Set(['stone-coated-pricelist', 'aluminium-pricelist'])

function when(...values: Array<string | undefined>): Date {
  for (const v of values) {
    if (!v) continue
    const d = new Date(v)
    if (!Number.isNaN(d.getTime())) return d
  }
  return new Date()
}

/** Absolute URLs for every image on a page, deduplicated, capped at 20. */
function imageUrls(images?: MediaImage[]): string[] {
  if (!images?.length) return []
  const urls = new Set<string>()
  for (const img of images) {
    const src = imageSrc(img, 1600)
    if (!src) continue
    urls.add(src.startsWith('http') ? src : absoluteUrl(src).replace(/\/$/, ''))
    // Google ignores anything past ~1000 images per URL; 20 is plenty and
    // keeps the sitemap small enough to parse quickly.
    if (urls.size >= 20) break
  }
  // Next 15 interpolates image/video text directly into its XML.
  return [...urls].map(escapeSitemapXmlText)
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  let data: SitemapData
  let media: MediaData | null = null

  try {
    data = await sanityFetch<SitemapData>({
      query: sitemapQuery,
      tags: ['post', 'page', 'category', 'tag', 'author'],
    })
  } catch {
    // Never serve a broken sitemap. A minimal valid one beats a 500, which
    // Search Console records as a fetch error against your submission.
    return [{ url: absoluteUrl('/'), lastModified: new Date(), priority: 1 }]
  }

  // Media is a nice-to-have. If it fails, ship the sitemap without it rather
  // than failing the whole thing.
  try {
    media = await sanityFetch<MediaData>({
      query: sitemapMediaQuery,
      tags: ['post', 'page'],
    })
  } catch {
    media = null
  }

  const postMedia = new Map((media?.posts || []).map((p) => [p.slug, p]))
  const pageMedia = new Map((media?.pages || []).map((p) => [p.slug, p]))

  const entries: MetadataRoute.Sitemap = [
    {
      url: absoluteUrl('/'),
      lastModified: new Date(),
      changeFrequency: 'weekly',
      priority: 1.0,
    },
  ]

  for (const p of data.pages || []) {
    if (p.slug === 'home' || !p.slug) continue
    const images = imageUrls(pageMedia.get(p.slug)?.images)
    entries.push({
      url: absoluteUrl('/' + p.slug + '/'),
      lastModified: when(p.updatedAt),
      changeFrequency: freq(p.slug, 'monthly'),
      priority: prio(p.slug, 0.7),
      ...(images.length ? { images } : {}),
    })
  }

  for (const p of data.posts || []) {
    if (!p.slug) continue
    const m = postMedia.get(p.slug)
    const images = imageUrls(m?.images)

    entries.push({
      url: absoluteUrl('/' + p.slug + '/'),
      lastModified: when(p.updatedAt, p.publishedAt),
      changeFrequency: freq(p.slug, 'monthly'),
      priority: prio(p.slug, 0.6),
      ...(images.length ? { images } : {}),
      // Replaces the old video-sitemap.xml.
      ...(m?.videoUrl
        ? {
            videos: [
              {
                title: escapeSitemapXmlText(m.title || p.slug),
                thumbnail_loc: images[0] || escapeSitemapXmlText(absoluteUrl(site.logo).replace(/\/$/, '')),
                description: escapeSitemapXmlText(m.excerpt || m.title || p.slug),
                content_loc: escapeSitemapXmlText(m.videoUrl),
                publication_date: m.publishedAt,
              },
            ],
          }
        : {}),
    })
  }

  // Blog index only. Pagination (/blogs-and-projects/page/N/), category
  // archives, tag archives and author archives are deliberately NOT listed:
  // Search Console (16 Nov 2026) showed ~60 of these thin listing URLs
  // soaking up crawl attention while 15 real articles sat "Discovered – not
  // indexed". Tag, author and pagination templates are noindex, follow;
  // category archives stay indexable; the price-list ones are re-added below.
  entries.push({
    url: absoluteUrl('/blogs-and-projects/'),
    lastModified: new Date(),
    changeFrequency: 'weekly',
    priority: 0.8,
  })

  // Category archives that act as money pages (price lists) stay listed.
  // The rest (/blogs/, /projectsblog/, /quotation/, /pvc/) are thin post
  // listings with no unique copy and remain out (decision 16 Nov 2026).
  for (const c of data.categories || []) {
    if (!c.slug || !MONEY_CATEGORY_SLUGS.has(c.slug)) continue
    entries.push({
      url: absoluteUrl('/' + c.slug + '/'),
      lastModified: when(c.updatedAt),
      changeFrequency: 'weekly',
      priority: prio(c.slug, 0.8),
    })
  }

  // Note: /search/ is deliberately absent. It is noindex — search result
  // pages are the textbook case of low-value crawlable URLs.

  // One entry per URL. A post and a page can share a slug (privacy-policy),
  // and the Sanity page blogs-and-projects repeats the blog index entry.
  const seen = new Set<string>()
  return entries.filter((e) => (seen.has(e.url) ? false : (seen.add(e.url), true)))
}
