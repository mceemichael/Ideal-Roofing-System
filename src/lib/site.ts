/**
 * Single source of truth for site-wide constants.
 *
 * Everything here was read off your live WordPress HTML so the migrated site
 * emits byte-identical metadata. Do not change values marked LOCKED without a
 * reason — they are what Google currently has indexed.
 */

export const site = {
  // LOCKED — must match your current canonical host exactly.
  url: 'https://idealroofingsystem.com',
  name: 'Ideal Roofing System',
  title: 'Ideal Roofing System | Best Roofing Company In Nigeria',
  // Was byte-identical to live's own (typo'd) meta description — "Aluminiun"
  // and a stray comma before "and installation". Fixed 2026-08-03 per an
  // explicit grammar-accuracy pass; a spelling fix carries none of the
  // ranking risk a URL/structure change would, so it's safe to diverge from
  // live's current (still-typo'd) description here.
  // Updated 2026-08-09: added "roofing company" so the meta description
  // actually contains the phrase the <title> and tagline both lead with —
  // it previously had "roofing industry" but never "company".
  description:
    "Ideal Roofing System, a trusted roofing company in Nigeria, specializes in the sales and installation of Aluminium and Stonecoated Roofing Sheets.",
  tagline: 'Leading Roofing Company In Nigeria',
  locale: 'en_US',
  themeColor: '#2f5aae',
  logo: '/wp-content/uploads/2026/03/Ideal-Roofing-Logo-SVG.svg',

  founded: '2009',
  reviewCount: 157,
  reviewRating: 4.9,

  // -------------------------------------------------------------------
  // TODO — VERIFY BEFORE CUTOVER
  // These must be byte-identical to your Google Business Profile. Local pack
  // rankings key off NAP consistency and this is the easiest thing to get
  // subtly wrong. I have deliberately not guessed the street address.
  // -------------------------------------------------------------------
  business: {
    legalName: 'Ideal Roofing System',
    registrationNumber: 'BN: 7788277',
    streetAddress: '83 Dopemu Rd, Orile Agege',
    addressLocality: 'Agege',
    addressRegion: 'Lagos State',
    postalCode: '102212',
    addressCountry: 'NG',
    // Found on your live /roof-area-calculator/ page. Verify the format
    // matches your Google Business Profile before cutover.
    telephone: '+2348059431517',
    telephoneDisplay: '08059431517',
    email: 'info@idealroofingsystem.com',
    latitude: 6.618799391108653,
    longitude: 3.312693551024671,
    priceRange: '₦₦',
    openingHours: [
      'Mo-Fr 08:00-18:00',
      'Sa 09:00-16:00',
    ],
    areaServed: ['Lagos', 'Ogun', 'Osun', 'Nigeria'],
  },

  social: {
    facebook: 'https://www.facebook.com/@idealroofingsystem',
    twitter: 'https://www.x.com/@idealroofingsys',
    twitterHandle: '@idealroofingsys',
    youtube: 'https://www.youtube.com/@idealroofingsystem',
    linkedin: 'https://www.linkedin.com/company/ide-roofing-system',
    instagram: 'https://instagram.com/idealroofingsystem',
    pinterest: 'https://www.pinterest.com/idealroofingsystem',
    whatsapp: 'https://wa.me/message/XMINKDTBAL5WN1',
  },

  /**
   * Payment accounts, as published on /thank-you-for-placing-an-order-with-us/.
   *
   * Rendered from here rather than from CMS content so there is exactly one
   * place to change them — a stale account number on a payment page is the
   * kind of mistake that costs real money.
   */
  bankAccounts: [
    { bank: 'Opay', accountName: 'Ideal Roofing Enterprise', accountNumber: '6115105062' },
    { bank: 'UBA', accountName: 'Ideal Roofing Enterprise', accountNumber: '1028818114' },
    { bank: 'Moniepoint MFB', accountName: 'Ideal Roofing Enterprise', accountNumber: '6042801549' },
  ],

  /** Footer line carried over from the live site. */
  footerNote:
    'If you got here, please patronize us to grow and give you better content',

  googleReviewUrl: 'https://g.page/r/CVdvYhPNN_F4EAI/review',
  facebookReviewUrl: 'https://www.facebook.com/share/1K4qkHMmUx/',

  analytics: {
    gtmId: 'GTM-P4W26V5G',
    // Second container added 2026-11-16. Both share one window.dataLayer;
    // only the primary GoogleTagManager component initializes it.
    gtmIds: ['GTM-P4W26V5G', 'GTM-WZK2PVVB'],
    adsenseHostAccount: 'ca-host-pub-2644536267352236',
  },

  // Real, third-party-sourced Google reviews widget shown on individual
  // posts (see .claude/rules/seo.md re: not adding self-serving review
  // markup — this is the legitimate, existing exception).
  //
  // This is Trustindex's own AMP embed page, used here as a plain iframe
  // src rather than for AMP. The documented plain <script> install (loader.js
  // pointed at directly, with or without a wrapping element) never actually
  // rendered anything in testing — it fetches review data successfully but
  // never finds/creates a mount point. This URL is what that same loader
  // ultimately runs inside of when Trustindex's own AMP integration embeds
  // it, and it works standalone: confirmed rendering real reviews via a bare
  // iframe pointed straight at it.
  trustindexWidgetIframeSrc: 'https://cdn.trustindex.io/amp-widget.html#76c08ed770ad9192df546679c7',

  // LOCKED — these prove domain ownership. Removing any one of them silently
  // breaks a webmaster tool or an ad account.
  verification: {
    google: 'kKtlpJmTfvBCOURN6iKp4FuTQ1eVQMCWGJTmV8yi4wA',
    bing: '2ABD4117B5FB587320BD3F375728C1C3',
    facebookDomain: 'oobmpifv52zi8az8cg11vw5ga4o4no',
    pinterest: '9d051f24fa72fbc1ce533b2b41ce075a',
    norton:
      'XZ7JDI-0NGGHLDN66J6DMIK5ICA-5PX20592H50UP1KB1LV-90OCIR05GTXTAJAN2JT3971EF7CQF1VGYULHPCYPXGD-7KXOTP942XHB-P2E2QDIF0I32ZDZ0EYTHF21',
  },
} as const

/** Main navigation — matches the live WordPress menu exactly. */
export const mainNav = [
  { label: 'Ideal Roofing System', href: '/' },
  { label: 'Services', href: '/services/' },
  {
    label: 'Updated Pricelist',
    href: '/pricelist/',
    children: [
      {
        label: 'Best Price of Aluminium Roofing Sheet in Nigeria',
        href: '/price-of-aluminium-roofing-sheets-in-2026/',
        // Appends the real current month/year at render time (see
        // `currentMonthYear()` in `@/lib/format`) instead of a hardcoded
        // string, so this never goes stale and never needs a manual edit.
        dated: true,
      },
      {
        label: 'Latest Price of Stone Coated (Gerard) Roof Sheet',
        href: '/price-of-stone-coated-gerard-in-lagos-2025/',
        dated: true,
      },
      {
        label: 'Latest Price of Rain Gutter / Water collector | 2026',
        href: '/price-of-pvc-rain-gutter-water-collector/',
        dated: false,
      },
    ],
  },
  { label: 'Roof Area Calculator', href: '/roof-area-calculator/' },
  { label: 'Projects', href: '/projects/' },
  { label: 'Blog', href: '/blogs-and-projects/' },
] as const

// Verified 2026-07-30 against the live site directly: /blogs-and-projects/
// has exactly 4 pages for 39 posts (10+10+10+9), confirming WordPress's
// default of 10/page. The original build guessed 14 without live access —
// that was wrong and would have under-paginated (3 pages instead of 4),
// leaving page/4/ 404 despite it being indexed and linked from page 3.
export const POSTS_PER_PAGE = 10

/**
 * Routes that must never be resolved by the /[slug] catch-all, because a
 * dedicated route file owns them.
 */
/**
 * The four commercial pricelist posts. On these routes the article title is
 * the page H1 (the query Google/Bing should associate with the URL) and the
 * header brand name is a styled <p> so it looks identical. Everywhere else
 * the header brand name stays the site's single H1, matching the old theme.
 */
export const MONEY_PAGE_SLUGS = new Set([
  'price-of-aluminium-roofing-sheets-in-2026',
  'price-of-stone-coated-gerard-in-lagos-2025',
  'price-of-pvc-rain-gutter-water-collector',
  'price-of-alu-zinc-in-lagos',
])

/**
 * Pricelists whose photo carousel renders as a design grid instead: one
 * card per design, colour swatches that swap the photo. See @/lib/designs.
 */
export const DESIGN_GRID_SLUGS = new Set(['price-of-stone-coated-gerard-in-lagos-2025'])

/**
 * Aluminium and Gerard get a stripped-down table of contents: every entry
 * except the price-table section(s) themselves is removed, so it's a direct
 * one- or two-link jump to pricing instead of a full outline. Alu-zinc and
 * the PVC gutter page keep the full outline.
 */
export const PRICELIST_ONLY_TOC_SLUGS = new Set([
  'price-of-aluminium-roofing-sheets-in-2026',
  'price-of-stone-coated-gerard-in-lagos-2025',
])

// Staff testimonials — live homepage's "People Say The Nicest Things" section
// (three named staff, star rating, quote). Hardcoded, not CMS content, same
// as SERVICES/REASONS on the homepage. Shared here (rather than duplicated)
// because the About Us page reuses the same three people. Ratings rounded to
// whole stars (live shows 4.5/4/4.5) since the star icon has no half-fill state.
export const TEAM = [
  {
    name: 'Michael Chibuzo',
    role: 'Sales Manager',
    rating: 5,
    quote:
      'I am not just interested in selling you our products, I am very much interested in listening to your needs and ensuring you get the very best of services',
    image: '/wp-content/uploads/2026/03/20250605_154718-scaled-e1772790568389.jpg',
  },
  {
    name: 'Adeshina Olabamiji',
    role: 'Site Project Manager',
    rating: 4,
    quote: 'I and my team are dedicated to provide you with the best roofing experience',
    image: '/wp-content/uploads/2026/03/IMG-20260310-WA0012-1536x2048.jpg',
  },
  {
    name: 'Jennifer Ogbodo',
    role: 'Customer Service',
    rating: 5,
    quote:
      'I am here to welcome you and make sure your questions about our roofing products are answered quickly and clearly.',
    image: '/team/jennifer-ogbodo.jpg',
  },
] as const

// Homepage-only addition. No rating is shown for Folake because none was
// provided.
export const HOMEPAGE_TEAM: readonly {
  name: string
  role: string
  image: string
  rating?: number
  quote?: string
}[] = [
  ...TEAM,
  {
    name: 'Folake Shotayo',
    role: 'Sales Representative',
    quote:
      'I help you compare our roofing options, get clear pricing, and choose the right materials for your project from start to finish.',
    image: '/team/folake-shotayo.jpg',
  },
]

export function slugFromPathname(pathname: string): string {
  return pathname.replace(/^\/+|\/+$/g, '').split('/')[0] || ''
}

export const RESERVED_SLUGS = new Set([
  'blogs-and-projects',
  'tag',
  'author',
  'api',
  'studio',
  'search',
  'sitemap.xml',
  'robots.txt',
  'feed.xml',
])

/**
 * Slugs that keep their featured/hero image in metadata (og:image, JSON-LD)
 * but don't render it as an on-page figure. Requested by Michael 2026-08-08
 * for the pricelist posts and the roof area calculator — pages already dense
 * with price tables/tools where the hero photo read as redundant. SEO image
 * signals (Open Graph, Twitter card, structured data) are untouched; only the
 * visual <figure> is suppressed.
 */
export const NO_HERO_IMAGE_SLUGS = new Set([
  'roofing-budget-for-a-4-bedroom-bungalow',
  'best-aluminium-thickness-for-flatroof',
  'aluminum-long-span-vs-aluminum-step-tiles-vs-metrocoppo',
  'aluminium-roofing-sheets-types-grades-price',
  'choosing-the-best-color-for-your-aluminum-roof',
  'stone-coated-vs-metrocopo',
  'nine-factors-to-consider-when-choosing-a-roofing-material',
  'price-of-aluminium-roofing-sheets-in-2026',
  'price-of-stone-coated-gerard-in-lagos-2025',
  'the-best-roof-to-use-aluminum-vs-stone-coated-roof',
  'how-to-budget-for-a-2-bedroom-bungalow',
  'price-of-pvc-rain-gutter-water-collector',
  'roof-area-calculator',
  'pricelist',
])
