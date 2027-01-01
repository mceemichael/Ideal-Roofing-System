import { notFound } from 'next/navigation'
import Image from 'next/image'
import Link from 'next/link'
import type { Metadata } from 'next'

import { sanityFetch } from '../../../../sanity/client'
import {
  postBySlugQuery,
  pageBySlugQuery,
  categoryBySlugQuery,
  relatedPostsQuery,
  allPostSlugsQuery,
  allPageSlugsQuery,
  allCategorySlugsQuery,
  commentsForDocumentQuery,
  projectsPreviewQuery,
} from '../../../../sanity/queries'
import { imageSrc } from '../../../../sanity/image'

import {
  DESIGN_GRID_SLUGS,
  MONEY_PAGE_SLUGS,
  NO_HERO_IMAGE_SLUGS,
  PRICELIST_ONLY_TOC_SLUGS,
  RESERVED_SLUGS,
  TEAM,
  site,
} from '@/lib/site'
import { buildMetadata, excerptFromBody } from '@/lib/seo'
import { cn } from '@/lib/cn'
import {
  articleSchema,
  breadcrumbSchema,
  faqSchema,
  graph,
  offerListSchema,
  organizationSchema,
  videoSchema,
  websiteSchema,
} from '@/lib/schema'
import { formatDate, isoDate, youtubeId } from '@/lib/format'
import { designsFromBody, splitAtCarousel } from '@/lib/designs'

import Container from '@/components/Container'
import Breadcrumbs from '@/components/Breadcrumbs'
import PortableBody from '@/components/PortableBody'
import WaterCollectorArticle, {
  isWaterCollectorPricelist,
} from '@/components/WaterCollectorArticle'
import TableOfContents from '@/components/TableOfContents'
import PostCard, { type PostCardData } from '@/components/PostCard'
import PageHeader from '@/components/PageHeader'
import JsonLd from '@/components/JsonLd'
import Comments, { type CommentData } from '@/components/Comments'
import TrustindexReviews from '@/components/TrustindexReviews'
import RoofProjectsGallery, {
  type RoofProjectData,
} from '@/components/RoofProjectsGallery'
import FaqList from '@/components/FaqList'
import DesignGrid from '@/components/DesignGrid'

/**
 * The catch-all that reproduces WordPress's flat URL structure.
 *
 * On the live site a root-level slug can be three different things:
 *   /price-of-alu-zinc-in-lagos/   → a post
 *   /pricelist/                    → a page
 *   /blogs/                        → a category archive (the /category/ base
 *                                     is stripped in your permalink settings)
 *
 * So this route resolves in that same precedence order. Doing it any other way
 * would silently change which content answers a URL, which is invisible in
 * testing and expensive in production.
 */

export const revalidate = 3600
export const dynamicParams = true

type Props = { params: Promise<{ slug: string }> }

/* ------------------------------------------------------------------ */
/* Static params                                                       */
/* ------------------------------------------------------------------ */

export async function generateStaticParams() {
  try {
    const [posts, pages, categories] = await Promise.all([
      sanityFetch<Array<{ slug: string }>>({ query: allPostSlugsQuery }),
      sanityFetch<Array<{ slug: string }>>({ query: allPageSlugsQuery }),
      sanityFetch<Array<{ slug: string }>>({ query: allCategorySlugsQuery }),
    ])

    const slugs = [...posts, ...pages, ...categories]
      .map((d) => d.slug)
      .filter((s): s is string => Boolean(s) && !RESERVED_SLUGS.has(s))

    return Array.from(new Set(slugs)).map((slug) => ({ slug }))
  } catch {
    // Do not fail the build on a CMS hiccup. Pages fall back to on-demand
    // rendering, which is slower on first hit but not broken.
    return []
  }
}

/* ------------------------------------------------------------------ */
/* Resolution                                                          */
/* ------------------------------------------------------------------ */

type Resolved =
  | { kind: 'post'; doc: any }
  | { kind: 'page'; doc: any }
  | { kind: 'category'; doc: any }
  | null

async function resolve(slug: string): Promise<Resolved> {
  if (RESERVED_SLUGS.has(slug)) return null

  const post = await sanityFetch<any>({
    query: postBySlugQuery,
    params: { slug },
    tags: ['post:' + slug],
  })
  if (post) return { kind: 'post', doc: post }

  const page = await sanityFetch<any>({
    query: pageBySlugQuery,
    params: { slug },
    tags: ['page:' + slug],
  })
  if (page) return { kind: 'page', doc: page }

  const category = await sanityFetch<any>({
    query: categoryBySlugQuery,
    params: { slug },
    tags: ['category:' + slug],
  })
  if (category) return { kind: 'category', doc: category }

  return null
}

/* ------------------------------------------------------------------ */
/* Metadata                                                            */
/* ------------------------------------------------------------------ */

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params
  const resolved = await resolve(slug)
  if (!resolved) return { title: 'Not found', robots: { index: false, follow: true } }

  const { kind, doc } = resolved
  const path = '/' + slug + '/'

  if (kind === 'post') {
    return buildMetadata({
      path,
      title: doc.title,
      description: doc.excerpt,
      seo: doc.seo,
      image: doc.featuredImage,
      type: 'article',
      publishedTime: doc.publishedAt,
      modifiedTime: doc.updatedAt,
      authorName: doc.author?.name,
    })
  }

  if (kind === 'page') {
    return buildMetadata({
      path,
      title: doc.title,
      // Without this, pages with no seo.description fall through to
      // site.description (the homepage's) — every such page then shows the
      // homepage's meta description in search results instead of its own.
      description: excerptFromBody(doc.body),
      seo: doc.seo,
      image: doc.heroImage,
    })
  }

  return buildMetadata({
    path,
    // The layout applies no title suffix (matches live WordPress posts/pages);
    // category archive titles build their own, matching live WordPress.
    title: doc.title + ' | ' + site.name,
    description: doc.description,
    seo: doc.seo,
  })
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export default async function SlugPage({ params }: Props) {
  const { slug } = await params
  const resolved = await resolve(slug)
  if (!resolved) notFound()

  if (resolved.kind === 'post') return <PostView post={resolved.doc} slug={slug} />
  if (resolved.kind === 'page') return <PageView page={resolved.doc} slug={slug} />
  return <CategoryView category={resolved.doc} slug={slug} />
}

/* ------------------------------------------------------------------ */
/* Post                                                                */
/* ------------------------------------------------------------------ */

/**
 * Groups the About Us post body into h2 sections, each optionally holding
 * h4/normal item pairs (e.g. "Why Nigerians Choose Us" → 4 reason cards).
 * A section with no items (e.g. "Where to Find Us") is just its own intro
 * text. Same "parse the real content, nothing invented" approach as
 * offersFromBody / parseServicesSection.
 */
type AboutSection = { heading: string; intro: string | null; items: Array<{ title: string; body: string }> }

function parseAboutSections(body: unknown): { opening: string; sections: AboutSection[] } {
  const blocks: any[] = Array.isArray(body) ? body : []
  const firstH2 = blocks.findIndex((b) => b?._type === 'block' && b.style === 'h2')
  const openingBlocks = firstH2 < 0 ? blocks : blocks.slice(0, firstH2)
  const opening = openingBlocks
    .filter((b) => b._type === 'block' && b.style === 'normal')
    .map(blockPlainText)
    .join('\n\n')

  const sections: AboutSection[] = []
  let current: AboutSection | null = null

  for (const block of firstH2 < 0 ? [] : blocks.slice(firstH2)) {
    if (block?._type !== 'block') continue
    const text = blockPlainText(block).trim()
    if (!text) continue

    if (block.style === 'h2') {
      current = { heading: text, intro: null, items: [] }
      sections.push(current)
      continue
    }
    if (!current) continue

    if (block.style === 'h4') {
      current.items.push({ title: text, body: '' })
      continue
    }

    const lastItem = current.items[current.items.length - 1]
    if (lastItem && !lastItem.body) {
      lastItem.body = text
    } else if (!current.items.length) {
      current.intro = current.intro ? current.intro + ' ' + text : text
    }
  }

  return { opening, sections }
}

function AboutUsLayout({ post }: { post: any }) {
  const { opening, sections } = parseAboutSections(post.body)

  if (!sections.length) {
    return (
      <div className="mx-auto max-w-prose">
        <PortableBody value={post.body} />
      </div>
    )
  }

  return (
    <>
      {opening ? (
        <div className="mx-auto max-w-prose">
          {opening.split('\n\n').map((para, i) => (
            <p key={i} className="mt-4 leading-relaxed text-white/85 first:mt-0">
              {para}
            </p>
          ))}
        </div>
      ) : null}

      {sections.map((section) =>
        section.items.length ? (
          <section key={section.heading} className="mt-12">
            <h2 className="text-2xl font-bold text-white sm:text-3xl">{section.heading}</h2>
            <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {section.items.map((item) => (
                <div
                  key={item.title}
                  className="rounded-xl border border-surface-border bg-white p-5 shadow-card transition-shadow hover:shadow-card-hover"
                >
                  <div className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-50 text-brand">
                    <svg viewBox="0 0 20 20" aria-hidden="true" className="h-5 w-5 fill-current">
                      <path d="M8.2 13.4 4.8 10l1.4-1.4 2 2 5-5L14.6 7l-6.4 6.4Z" />
                    </svg>
                  </div>
                  <h3 className="mt-3 font-bold text-ink">{item.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{item.body}</p>
                </div>
              ))}
            </div>
          </section>
        ) : (
          <div key={section.heading} className="mx-auto mt-12 max-w-prose">
            <h2 className="text-2xl font-bold text-white sm:text-3xl">{section.heading}</h2>
            {section.intro ? (
              <p className="mt-4 leading-relaxed text-white/85">{section.intro}</p>
            ) : null}
          </div>
        )
      )}

      <section className="mt-12">
        <h2 className="text-center text-2xl font-bold text-white sm:text-3xl">Meet the Team</h2>
        <div className="mt-8 grid gap-10 sm:grid-cols-3">
          {TEAM.map((member) => (
            <div key={member.name} className="text-center">
              <Image
                src={member.image}
                alt={member.name + ' (' + member.role + ')'}
                width={600}
                height={800}
                sizes="(max-width: 640px) 60vw, 300px"
                className="mx-auto aspect-[3/4] w-full max-w-[220px] rounded-xl object-cover"
              />
              <div
                className="mt-4 flex items-center justify-center gap-1"
                role="img"
                aria-label={'Rated ' + member.rating + ' out of 5'}
              >
                {[0, 1, 2, 3, 4].map((i) => (
                  <svg
                    key={i}
                    viewBox="0 0 20 20"
                    aria-hidden="true"
                    className={cn('h-4 w-4', i < member.rating ? 'fill-accent' : 'fill-white/20')}
                  >
                    <path d="M9.05 2.93c.3-.92 1.6-.92 1.9 0l1.36 4.18a1 1 0 00.95.69h4.4c.97 0 1.37 1.24.59 1.81l-3.56 2.59a1 1 0 00-.36 1.12l1.36 4.18c.3.92-.75 1.69-1.54 1.12l-3.56-2.59a1 1 0 00-1.18 0l-3.56 2.59c-.78.57-1.83-.2-1.53-1.12l1.36-4.18a1 1 0 00-.37-1.12L1.75 9.61c-.78-.57-.38-1.81.59-1.81h4.4a1 1 0 00.95-.69l1.36-4.18Z" />
                  </svg>
                ))}
              </div>
              <p className="mt-3 font-semibold text-white">{member.name}</p>
              <p className="text-sm text-white/80">{member.role}</p>
              <p className="mt-3 text-sm leading-relaxed text-white/85">{member.quote}</p>
            </div>
          ))}
        </div>
      </section>
    </>
  )
}

async function PostView({ post, slug }: { post: any; slug: string }) {
  const categoryIds = (post.categories || [])
    .map((c: any) => c._id)
    .filter(Boolean)

  const [related, comments] = await Promise.all([
    categoryIds.length > 0
      ? sanityFetch<PostCardData[]>({
          query: relatedPostsQuery,
          params: { slug, categoryIds },
        }).catch(() => [])
      : Promise.resolve([] as PostCardData[]),
    sanityFetch<CommentData[]>({
      query: commentsForDocumentQuery,
      params: { documentId: post._id },
      tags: ['comment'],
    }).catch(() => [] as CommentData[]),
  ])

  const crumbs = [
    { name: 'Home', path: '/' },
    { name: 'Blog', path: '/blogs-and-projects/' },
    { name: post.title, path: '/' + slug + '/' },
  ]

  const heroSrc = imageSrc(post.featuredImage, 1200)
  // Metadata/structured-data image signals (og:image, JSON-LD) stay wired to
  // heroSrc regardless — only the on-page <figure> is suppressed for these
  // slugs. See NO_HERO_IMAGE_SLUGS in @/lib/site.
  const showHero = heroSrc && !NO_HERO_IMAGE_SLUGS.has(slug)
  const ytId = post.videoUrl ? youtubeId(post.videoUrl) : null
  // Design grid replaces the photo carousel in place; if the body ever stops
  // parsing into designs, the plain render below still shows everything.
  const designs = DESIGN_GRID_SLUGS.has(slug) ? designsFromBody(post.body) : []
  const designBody = splitAtCarousel(post.body)

  return (
    <>
      <JsonLd
        data={graph(
          organizationSchema(),
          websiteSchema(),
          articleSchema({ ...post, slug }),
          breadcrumbSchema(crumbs),
          post.videoUrl
            ? videoSchema({
                url: post.videoUrl,
                title: post.title,
                description: post.excerpt,
                // maxresdefault.jpg only exists for higher-resolution
                // uploads; YouTube 404s it for older/lower-res videos.
                // hqdefault.jpg is generated for every video, so it's a safe
                // fallback for Google's thumbnailUrl fetch (matches the
                // client-side onError fallback in YouTubeEmbed.tsx).
                thumbnailUrl: ytId
                  ? [
                      'https://i.ytimg.com/vi/' + ytId + '/maxresdefault.jpg',
                      'https://i.ytimg.com/vi/' + ytId + '/hqdefault.jpg',
                    ]
                  : heroSrc,
                uploadDate: post.publishedAt,
              })
            : null,
          post.faq?.length ? faqSchema(post.faq) : null,
          MONEY_PAGE_SLUGS.has(slug)
            ? offerListSchema({
                slug,
                title: post.title,
                updatedAt: post.updatedAt,
                body: post.body,
                image: heroSrc,
              })
            : null
        )}
      />

      <Container as="article" className="py-8 sm:py-12">
        <div className="mx-auto max-w-prose">
          <Breadcrumbs items={crumbs} />

          {post.categories?.length ? (
            <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-white">
              {post.categories.map((c: any) => c.title).join(' · ')}
            </p>
          ) : null}

          {/* Money pages: this title is the H1. Everywhere else the header
              brand name is the H1 and this stays an H2. Same classes either way. */}
          {MONEY_PAGE_SLUGS.has(slug) ? (
            <h1 className="text-3xl font-bold leading-tight text-white sm:text-4xl">
              {post.title}
            </h1>
          ) : (
            <h2 className="text-3xl font-bold leading-tight text-white sm:text-4xl">
              {post.title}
            </h2>
          )}

          {/* white/85, not /70: the date text alone was 4.03:1 on this background, fails WCAG AA */}
          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-white/85">
            {post.author?.name ? (
              <>
                <span>
                  by{' '}
                  <Link
                    href={'/author/' + post.author.slug + '/'}
                    className="font-medium text-white/85 transition-colors hover:text-white"
                  >
                    {post.author.name}
                  </Link>
                </span>
                <span aria-hidden="true">·</span>
              </>
            ) : null}
            {post.publishedAt ? (
              <time dateTime={isoDate(post.publishedAt)}>
                {formatDate(post.publishedAt)}
              </time>
            ) : null}
            {post.updatedAt && post.updatedAt !== post.publishedAt ? (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  Updated{' '}
                  <time dateTime={isoDate(post.updatedAt)}>
                    {formatDate(post.updatedAt)}
                  </time>
                </span>
              </>
            ) : null}
            {post.readingTime ? (
              <>
                <span aria-hidden="true">·</span>
                <span>{post.readingTime} min read</span>
              </>
            ) : null}
          </div>
        </div>

        {showHero ? (
          <figure className="mx-auto mt-8 max-w-3xl">
            <Image
              src={heroSrc}
              alt={post.featuredImage?.alt || post.title}
              width={1200}
              height={800}
              // The hero is the LCP element on every post. Priority-loading it
              // is most of the Core Web Vitals win over the WordPress build.
              priority
              sizes="(max-width: 768px) 100vw, 768px"
              className="h-auto w-full rounded-xl"
            />
            {post.featuredImage?.caption ? (
              <figcaption className="mt-2 text-center text-sm text-white/85">
                {post.featuredImage.caption}
              </figcaption>
            ) : null}
          </figure>
        ) : null}

        {/* About Us renders its own full-width card grids (matching the
            /services/ page pattern) — kept out of the max-w-prose column
            below so the grids aren't squeezed to 760px. */}
        {slug === 'about-us' ? <div className="mt-8"><AboutUsLayout post={post} /></div> : null}

        <div className="mx-auto mt-8 max-w-prose">
          {MONEY_PAGE_SLUGS.has(slug) ? (
            <TableOfContents
              body={post.body}
              fixHeadingOrder
              pricelistOnly={PRICELIST_ONLY_TOC_SLUGS.has(slug)}
            />
          ) : null}

          {slug === 'about-us' ? null : isWaterCollectorPricelist(slug) ? (
            <WaterCollectorArticle body={post.body} />
          ) : designs.length ? (
            <>
              <PortableBody value={designBody.before} fixHeadingOrder />
              <DesignGrid designs={designs} />
              <PortableBody value={designBody.after} fixHeadingOrder />
            </>
          ) : (
            <PortableBody
              value={post.body}
              fixHeadingOrder={MONEY_PAGE_SLUGS.has(slug)}
            />
          )}

          <TrustindexReviews />

          {post.tags?.length ? (
            <div className="mt-10 border-t border-white/20 pt-6">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-white/85">
                Tags
              </h2>
              <ul className="mt-3 flex flex-wrap gap-2">
                {post.tags.map((t: any) => (
                  <li key={t.slug}>
                    <Link
                      href={'/tag/' + t.slug + '/'}
                      className="inline-block rounded-full border border-white/30 px-3 py-1 text-sm text-white/85 transition-colors hover:border-white hover:text-white"
                    >
                      {t.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {post.author?.bio ? (
            <aside className="mt-10 flex gap-4 rounded-xl border border-white/20 bg-white/10 p-5">
              {post.author.avatarUrl || post.author.avatar ? (
                <Image
                  src={imageSrc(post.author.avatar, 128) || post.author.avatarUrl}
                  alt={post.author.name}
                  width={64}
                  height={64}
                  className="h-16 w-16 shrink-0 rounded-full object-cover"
                />
              ) : null}
              <div>
                <p className="font-semibold text-white">{post.author.name}</p>
                {post.author.role ? (
                  <p className="text-sm text-white/85">{post.author.role}</p>
                ) : null}
                <p className="mt-1.5 text-sm leading-relaxed text-white/85">
                  {post.author.bio}
                </p>
              </div>
            </aside>
          ) : null}

          <CtaBlock />

          <Comments
            comments={comments}
            documentId={post._id}
            documentType="post"
          />
        </div>

        {related.length ? (
          <section className="mt-16">
            <h2 className="mb-6 text-2xl font-bold text-white">Related reading</h2>
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {related.map((p) => (
                <PostCard key={p._id} post={p} />
              ))}
            </div>
          </section>
        ) : null}
      </Container>
    </>
  )
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

function blockPlainText(block: { children?: Array<{ text?: string }> }): string {
  return (block.children || []).map((c) => c.text || '').join('')
}

/** Intro, then galleries, then "Completed roof projects by design" and the rest. */
function ProjectsLayout({ page }: { page: any }) {
  const body = Array.isArray(page.body) ? page.body : []
  const headingAt = body.findIndex((block: any) => {
    if (block._type !== 'block' || block.style !== 'h2') return false
    return /completed roof projects by design/i.test(blockPlainText(block))
  })
  const before = headingAt < 0 ? body : body.slice(0, headingAt)
  const after = headingAt < 0 ? [] : body.slice(headingAt)

  return (
    <>
      <div className="mx-auto max-w-prose">
        <PortableBody value={before} />
      </div>
      {page.projects?.length ? (
        <RoofProjectsGallery projects={page.projects as RoofProjectData[]} />
      ) : null}
      {after.length ? (
        <div className="mx-auto max-w-prose">
          <PortableBody value={after} />
        </div>
      ) : null}
    </>
  )
}

/**
 * Parses the real /services/ page body (h4 title, normal description, an
 * optional legacyImage right after — the exact shape the WordPress content
 * was migrated in as) into cards, plus whatever heading/hero precedes the
 * first service. Nothing invented — same "parse what's actually there"
 * approach as offersFromBody in @/lib/schema. Falls back to the raw
 * PortableBody render if the shape ever changes in the Studio.
 */
type ParsedService = {
  title: string
  description: string
  image: { asset?: unknown; legacyUrl?: string } | null
}

function parseServicesSection(body: unknown): {
  eyebrow: string | null
  heading: string | null
  heroImage: { asset?: unknown; legacyUrl?: string } | null
  services: ParsedService[]
} {
  const blocks: any[] = Array.isArray(body) ? body : []
  const services: ParsedService[] = []
  let firstServiceIndex = -1

  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i]
    if (block?._type !== 'block' || block.style !== 'h4') continue
    const next = blocks[i + 1]
    if (!next || next._type !== 'block' || next.style !== 'normal') continue
    if (firstServiceIndex < 0) firstServiceIndex = i
    const after = blocks[i + 2]
    services.push({
      title: blockPlainText(block),
      description: blockPlainText(next),
      image: after?._type === 'legacyImage' ? after : null,
    })
  }

  const intro = firstServiceIndex < 0 ? blocks : blocks.slice(0, firstServiceIndex)
  const eyebrowBlock = intro.find((b) => b._type === 'block' && b.style === 'h4')
  const headingBlocks = intro.filter((b) => b._type === 'block' && b.style === 'h2')
  const heroImage = intro.find((b) => b._type === 'legacyImage') || null

  return {
    eyebrow: eyebrowBlock ? blockPlainText(eyebrowBlock) : null,
    heading: headingBlocks.length ? blockPlainText(headingBlocks[headingBlocks.length - 1]) : null,
    heroImage,
    services,
  }
}

function ServicesLayout({ page }: { page: any }) {
  const { eyebrow, heading, heroImage, services } = parseServicesSection(page.body)

  // Shape changed in the Studio and no longer parses as services — never
  // silently drop the content, fall back to the plain render.
  if (!services.length) {
    return (
      <div className="mx-auto max-w-prose">
        <PortableBody value={page.body} />
      </div>
    )
  }

  const heroSrc = imageSrc(heroImage, 1400)

  return (
    <>
      <div className="mx-auto max-w-2xl text-center">
        {eyebrow ? (
          <p className="text-sm font-semibold uppercase tracking-wider text-white">
            {eyebrow}
          </p>
        ) : null}
        {heading ? (
          <h2 className="mt-2 text-2xl font-bold text-white sm:text-3xl">{heading}</h2>
        ) : null}
      </div>

      {heroSrc ? (
        <Image
          src={heroSrc}
          alt={heading || page.title}
          width={1400}
          height={700}
          sizes="(max-width: 1024px) 100vw, 1024px"
          className="mx-auto mt-8 aspect-[2/1] w-full max-w-4xl rounded-xl object-cover"
        />
      ) : null}

      <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {services.map((service) => {
          const src = imageSrc(service.image, 800)
          return (
            <article
              key={service.title}
              className="group flex flex-col overflow-hidden rounded-xl border border-surface-border bg-white shadow-card transition-shadow hover:shadow-card-hover"
            >
              {src ? (
                <Image
                  src={src}
                  alt={service.title}
                  width={800}
                  height={600}
                  sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 360px"
                  className="aspect-[4/3] w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                />
              ) : null}
              <div className="flex flex-1 flex-col p-5">
                <h3 className="text-lg font-bold text-ink">{service.title}</h3>
                <p className="mt-2 flex-1 text-sm leading-relaxed text-ink-muted">
                  {service.description}
                </p>
              </div>
            </article>
          )
        })}
      </div>
    </>
  )
}

async function PageView({ page, slug }: { page: any; slug: string }) {
  const crumbs = [
    { name: 'Home', path: '/' },
    { name: page.title, path: '/' + slug + '/' },
  ]
  const heroSrc = imageSrc(page.heroImage, 1600)
  // See NO_HERO_IMAGE_SLUGS in @/lib/site — metadata/schema keep referencing
  // page.heroImage regardless; only this on-page figure is suppressed.
  const showHero = heroSrc && !NO_HERO_IMAGE_SLUGS.has(slug)

  const [comments, projectsPreview] = await Promise.all([
    sanityFetch<CommentData[]>({
      query: commentsForDocumentQuery,
      params: { documentId: page._id },
      tags: ['comment'],
    }).catch(() => [] as CommentData[]),
    slug === 'pricelist'
      ? sanityFetch<{ projects?: any[] } | null>({
          query: projectsPreviewQuery,
          tags: ['page:projects'],
        }).catch(() => null)
      : Promise.resolve(null),
  ])

  return (
    <>
      <JsonLd
        data={graph(
          organizationSchema(),
          websiteSchema(),
          breadcrumbSchema(crumbs),
          page.faq?.length ? faqSchema(page.faq) : null
        )}
      />

      <PageHeader title={page.title} />

      <Container className="py-10">
        <div className="mx-auto max-w-prose">
          <Breadcrumbs items={crumbs} />
        </div>

        {showHero ? (
          <figure className="mx-auto mb-8 max-w-4xl">
            <Image
              src={heroSrc}
              alt={page.heroImage?.alt || page.title}
              width={1600}
              height={900}
              priority
              sizes="(max-width: 1024px) 100vw, 1024px"
              className="h-auto w-full rounded-xl"
            />
          </figure>
        ) : null}

        {slug === 'projects' ? (
          <ProjectsLayout page={page} />
        ) : slug === 'services' ? (
          <ServicesLayout page={page} />
        ) : (
          <div className="mx-auto max-w-prose">
            <PortableBody value={page.body} />
          </div>
        )}

        {slug === 'pricelist' ? (
          <ProjectsTeaser projects={projectsPreview?.projects} />
        ) : null}

        <div className="mx-auto max-w-prose">
          {slug === 'projects' && page.faq?.length ? (
            <FaqList items={page.faq} />
          ) : null}
          <CtaBlock />

          <Comments
            comments={comments}
            documentId={page._id}
            documentType="page"
          />
        </div>
      </Container>
    </>
  )
}

/* ------------------------------------------------------------------ */
/* Category archive                                                    */
/* ------------------------------------------------------------------ */

/**
 * Short "Related reading" links on the code-rendered pricelist archives, so
 * buying guides that sit deep in the blog get a crawl path from the money
 * pages (Search Console plan, 16 Nov 2026). Additions only.
 */
const CATEGORY_RELATED: Record<string, Array<{ href: string; label: string }>> = {
  'stone-coated-pricelist': [
    {
      href: '/stone-coated-roofing-sheet-suppliers-in-nigeria/',
      label: 'how to choose a stone-coated roofing tile supplier in Nigeria',
    },
    {
      href: '/why-is-stone-coated-roofing-cheaper/',
      label: 'why stone-coated roofing is cheaper in recent times',
    },
  ],
  'aluminium-pricelist': [
    {
      href: '/aluminium-roofing-sheet-suppliers-in-nigeria/',
      label: 'how to choose an aluminium roofing sheet supplier in Nigeria',
    },
  ],
}

function CategoryView({ category, slug }: { category: any; slug: string }) {
  const posts: PostCardData[] = category.posts || []
  const related = CATEGORY_RELATED[slug] || []
  const crumbs = [
    { name: 'Home', path: '/' },
    { name: category.title, path: '/' + slug + '/' },
  ]

  return (
    <>
      <JsonLd
        data={graph(organizationSchema(), websiteSchema(), breadcrumbSchema(crumbs))}
      />

      <PageHeader
        title={category.title}
        description={category.description}
        asHeading={slug === 'stone-coated-pricelist' ? 'h1' : 'h2'}
      />

      <Container className="py-10">
        <Breadcrumbs items={crumbs} />

        {posts.length ? (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {posts.map((p, i) => (
              <PostCard key={p._id} post={p} priority={i < 3} />
            ))}
          </div>
        ) : (
          <p className="py-12 text-center text-white/85">
            No posts in this category yet.
          </p>
        )}

        {related.length ? (
          <p className="mt-10 text-white/85">
            Related reading:{' '}
            {related.map((r, i) => (
              <span key={r.href}>
                {i > 0 ? (i === related.length - 1 ? ', and ' : ', ') : null}
                <Link href={r.href} className="underline underline-offset-2 hover:text-white">
                  {r.label}
                </Link>
              </span>
            ))}
            .
          </p>
        ) : null}
      </Container>
    </>
  )
}

/* ------------------------------------------------------------------ */
/* Shared CTA                                                          */
/* ------------------------------------------------------------------ */

/**
 * One real photo per material family (aluminium, stone-coated, paint), in
 * that order, then whatever's left over up to `count` — not the full
 * lightbox gallery (that's RoofProjectsGallery on /projects/ itself), just
 * enough real, already-shot project photos to back up the CTA below them.
 */
function pickPreviewPhotos(projects: any[] | null | undefined, count = 6) {
  const families = ['aluminium', 'stonecoated', 'paint']
  const withPhotos = (projects || []).filter((p) => p.photos?.length)
  const picked: Array<{ src: string; alt: string }> = []
  const used = new Set<any>()

  for (const family of families) {
    const match = withPhotos.find((p) => (p.family || 'stonecoated') === family && !used.has(p))
    if (!match) continue
    const src = imageSrc(match.photos[0], 800)
    if (!src) continue
    used.add(match)
    picked.push({ src, alt: match.photos[0].alt || (match.title || 'Completed roof project') })
  }

  for (const p of withPhotos) {
    if (picked.length >= count || used.has(p)) continue
    const src = imageSrc(p.photos[0], 800)
    if (!src) continue
    used.add(p)
    picked.push({ src, alt: p.photos[0].alt || (p.title || 'Completed roof project') })
  }

  return picked.slice(0, count)
}

function ProjectsTeaser({ projects }: { projects?: any[] | null }) {
  const photos = pickPreviewPhotos(projects)

  return (
    <aside className="mx-auto mt-10 max-w-2xl rounded-xl border border-white/20 bg-white/10 p-6 text-center sm:p-8">
      <h2 className="text-xl font-bold text-white sm:text-2xl">
        See these materials on real roofs
      </h2>
      <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-white/85">
        Prices are one thing. Look at completed aluminium, stone-coated and
        roof-paint jobs we have already installed across Nigeria.
      </p>

      {photos.length ? (
        <div className="mx-auto mt-6 grid max-w-lg grid-cols-3 gap-2 sm:gap-3">
          {photos.map((photo, i) => (
            <Image
              key={photo.src + i}
              src={photo.src}
              alt={photo.alt}
              width={400}
              height={300}
              sizes="(max-width: 640px) 33vw, 200px"
              className="aspect-[4/3] w-full rounded-lg object-cover"
            />
          ))}
        </div>
      ) : null}

      <Link
        href="/projects/"
        className="mt-6 inline-block rounded-lg bg-white px-5 py-3 text-sm font-semibold text-secondary transition-colors hover:bg-white/90"
      >
        See completed projects
      </Link>
    </aside>
  )
}

function CtaBlock() {
  return (
    <aside className="mt-12 rounded-xl bg-brand p-6 text-center text-white sm:p-8">
      <h2 className="text-xl font-bold sm:text-2xl">
        Need a quote for your roof?
      </h2>
      <p className="mx-auto mt-2 max-w-md text-sm text-white/85">
        Send us your roof plan or dimensions on WhatsApp and we will send back a
        detailed breakdown.
      </p>
      <div className="mt-5 flex flex-wrap justify-center gap-3">
        <a
          href={site.social.whatsapp}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-lg bg-white px-5 py-3 text-sm font-semibold text-brand transition-colors hover:bg-brand-50"
        >
          Chat on WhatsApp
        </a>
        <Link
          href="/pricelist/"
          className="rounded-lg border border-white/40 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-white/10"
        >
          See current prices
        </Link>
      </div>
    </aside>
  )
}
