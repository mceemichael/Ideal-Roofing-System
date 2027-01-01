/**
 * Auto-fit Proforma Invoices / E-Receipts onto a single A4 printed page.
 *
 * The pure math lives in computeOnePageScale() so it can be unit-tested.
 * applyOnePageFit() / resetOnePageFit() are DOM helpers used by the
 * useOnePagePrint() hook in src/components/staff/useOnePagePrint.ts.
 *
 * How it works (desktop Chrome and iPhone Safari / Chrome, which is WebKit):
 *  1. The sheet is measured inside a hidden 794px-wide iframe that carries the
 *     page's stylesheets with the @media print rules unwrapped, and with the
 *     sheet laid out at the A4 printable width (198mm). A phone screen is only
 *     ~390px wide, so measuring the live sheet would see text wrapped onto many
 *     more lines and produce a far too small scale.
 *  2. If the sheet is taller than one printable A4 page, the compact print
 *     density (.print-compact, see staff.css) is switched on and it is measured
 *     again.
 *  3. If it is still too tall, CSS zoom shrinks it. Unlike transform: scale(),
 *     zoom also shrinks the layout box, so no unscaled "ghost" height spills
 *     onto a second page, and the sheet keeps the full page width.
 *  The wrapper is never given a fixed height or overflow: hidden, so nothing
 *  can be clipped.
 */

/** CSS px per mm at the standard 96dpi reference. */
export const CSS_PX_PER_MM = 96 / 25.4

/** @page margin used for staff prints (see staff.css). */
export const PRINT_PAGE_MARGIN_MM = 6

/** A4 portrait height. */
export const A4_HEIGHT_MM = 297

/** A4 portrait width. */
export const A4_WIDTH_MM = 210

/**
 * Target printable height: 281mm. A4 minus 2 x 6mm margins is 285mm; the extra
 * 4mm absorbs browser rounding, borders and sub-pixel layout so the sheet can
 * never spill onto a second page.
 */
export const ONE_PAGE_TARGET_HEIGHT_MM = 281

export const ONE_PAGE_TARGET_HEIGHT_PX = ONE_PAGE_TARGET_HEIGHT_MM * CSS_PX_PER_MM

/** A4 printable width: 210mm minus 2 x 6mm margins = 198mm (~748px). */
export const PRINT_CONTENT_WIDTH_MM = A4_WIDTH_MM - 2 * PRINT_PAGE_MARGIN_MM

/** Width of the hidden measuring iframe: A4 width at 96dpi (~794px), wide enough for sm: styles. */
export const MEASURE_IFRAME_WIDTH_PX = Math.round(A4_WIDTH_MM * CSS_PX_PER_MM)

/** Extra safety margin applied to the computed zoom (font / rounding differences between browsers). */
export const ZOOM_SAFETY_MARGIN = 0.97

/** Never shrink below this (keeps text readable); beyond it the document may flow onto more pages. */
export const MIN_ONE_PAGE_SCALE = 0.4

/** Class that switches on the compact print density (see staff.css). */
export const PRINT_COMPACT_CLASS = 'print-compact'

/**
 * Scale factor that makes contentHeightPx fit inside targetHeightPx.
 * Returns 1 when the content already fits (never scales up).
 */
export function computeOnePageScale(
  contentHeightPx: number,
  targetHeightPx: number = ONE_PAGE_TARGET_HEIGHT_PX,
): number {
  if (!Number.isFinite(contentHeightPx) || contentHeightPx <= 0) return 1
  if (!Number.isFinite(targetHeightPx) || targetHeightPx <= 0) return 1
  // 1px tolerance for fractional layout heights
  if (contentHeightPx <= targetHeightPx + 1) return 1
  const raw = targetHeightPx / contentHeightPx
  const clamped = Math.max(MIN_ONE_PAGE_SCALE, Math.min(1, raw))
  // Round down to 3 decimals so rounding never pushes content past the target
  return Math.floor(clamped * 1000) / 1000
}

/**
 * Zoom to apply for content that is still taller than one page after compact
 * density: the fitting scale reduced by the safety margin (never below the
 * minimum). Returns 1 when the content fits.
 */
export function computePrintZoom(
  contentHeightPx: number,
  targetHeightPx: number = ONE_PAGE_TARGET_HEIGHT_PX,
): number {
  const scale = computeOnePageScale(contentHeightPx, targetHeightPx)
  if (scale >= 1) return 1
  const safe = Math.floor(scale * ZOOM_SAFETY_MARGIN * 1000) / 1000
  return Math.max(MIN_ONE_PAGE_SCALE, safe)
}

export interface OnePageFitResult {
  /** Zoom applied to the sheet (1 = none). */
  zoom: number
  /** Whether the compact print density was switched on. */
  compact: boolean
  /** Height (CSS px) measured at A4 printable width with normal print spacing. */
  naturalHeight: number
  /** Height (CSS px) measured with compact spacing (== naturalHeight when not compacted). */
  fittedHeight: number
  /** Whether the measurement came from the A4 iframe (false = fallback to the live sheet). */
  measuredInFrame: boolean
}

const FIT_ATTR = 'data-print-fit-scale'
const COMPACT_ATTR = 'data-print-fit-compact'

function clearSheetStyles(sheet: HTMLElement) {
  sheet.style.removeProperty('transform')
  sheet.style.removeProperty('transform-origin')
  sheet.style.removeProperty('width')
  sheet.style.removeProperty('max-width')
  sheet.style.removeProperty('zoom')
  sheet.classList.remove(PRINT_COMPACT_CLASS)
}

function clearWrapperStyles(wrapper: HTMLElement) {
  wrapper.style.removeProperty('height')
  wrapper.style.removeProperty('overflow')
  wrapper.style.removeProperty('width')
  wrapper.removeAttribute(FIT_ATTR)
  wrapper.removeAttribute(COMPACT_ATTR)
}

/** Remove any fit scaling (after printing, so the screen view is unchanged). */
export function resetOnePageFit(wrapper: HTMLElement | null, sheet: HTMLElement | null) {
  if (sheet) clearSheetStyles(sheet)
  if (wrapper) clearWrapperStyles(wrapper)
}

function sheetHeight(sheet: HTMLElement): number {
  return Math.max(sheet.scrollHeight, sheet.offsetHeight, sheet.getBoundingClientRect().height)
}

function isPrintMedia(mediaText: string): boolean {
  return /(^|[\s,(])print([\s,)]|$)/.test(mediaText) && !/\bnot\s+print\b/.test(mediaText)
}

function serializeRules(rules: CSSRuleList, out: string[]): void {
  for (const rule of Array.from(rules)) {
    const media = (rule as CSSMediaRule).media
    if (media && (rule as CSSGroupingRule).cssRules && rule.type === 4 /* MEDIA_RULE */) {
      const text = media.mediaText || ''
      if (isPrintMedia(text)) {
        // Unwrap: print rules become ordinary rules inside the measuring iframe.
        serializeRules((rule as CSSGroupingRule).cssRules, out)
      } else if (/\bnot\b/.test(text) && /print/.test(text)) {
        out.push(rule.cssText)
      } else if (/print/.test(text)) {
        // e.g. "screen and print" - skip
      } else {
        out.push(rule.cssText)
      }
      continue
    }
    out.push(rule.cssText)
  }
}

/**
 * All CSS of the page as text, with @media print blocks unwrapped so the print
 * layout applies on screen inside the measuring iframe.
 */
export function collectMeasureCss(doc: Document): string {
  const out: string[] = []
  for (const sheet of Array.from(doc.styleSheets)) {
    let rules: CSSRuleList | null = null
    try {
      rules = sheet.cssRules
    } catch {
      rules = null
    }
    if (rules) serializeRules(rules, out)
  }
  return out.join('\n')
}

interface MeasureFrame {
  iframe: HTMLIFrameElement
  sheet: HTMLElement
  wrapper: HTMLElement
}

function createMeasureFrame(wrapper: HTMLElement): MeasureFrame | null {
  const doc = wrapper.ownerDocument
  if (!doc || !doc.body || typeof doc.createElement !== 'function') return null
  const iframe = doc.createElement('iframe')
  iframe.setAttribute('aria-hidden', 'true')
  iframe.setAttribute('tabindex', '-1')
  iframe.setAttribute('data-print-measure-frame', '')
  iframe.style.cssText =
    'position:fixed;left:-10000px;top:0;width:' +
    MEASURE_IFRAME_WIDTH_PX +
    'px;height:4000px;border:0;visibility:hidden;pointer-events:none;'
  doc.body.appendChild(iframe)
  const idoc = iframe.contentDocument
  if (!idoc) {
    iframe.remove()
    return null
  }
  idoc.open()
  idoc.write('<!doctype html><html><head></head><body></body></html>')
  idoc.close()
  const base = idoc.createElement('base')
  base.href = doc.baseURI
  idoc.head.appendChild(base)
  const css = collectMeasureCss(doc)
  if (css) {
    const style = idoc.createElement('style')
    style.textContent = css
    idoc.head.appendChild(style)
  } else {
    // Fallback: link the same stylesheets (print rules would not apply, but layout stays sane).
    for (const node of Array.from(doc.querySelectorAll('link[rel="stylesheet"], style'))) {
      idoc.head.appendChild(node.cloneNode(true))
    }
  }
  idoc.body.className = doc.body.className
  idoc.body.style.margin = '0'
  idoc.body.style.padding = '0'
  const cloneWrapper = wrapper.cloneNode(true) as HTMLElement
  cloneWrapper.style.removeProperty('height')
  cloneWrapper.style.removeProperty('overflow')
  cloneWrapper.style.width = PRINT_CONTENT_WIDTH_MM + 'mm'
  cloneWrapper.style.maxWidth = 'none'
  cloneWrapper.style.margin = '0'
  idoc.body.appendChild(cloneWrapper)
  const cloneSheet = cloneWrapper.querySelector<HTMLElement>('.invoice-sheet')
  if (!cloneSheet) {
    iframe.remove()
    return null
  }
  cloneSheet.style.removeProperty('zoom')
  cloneSheet.style.removeProperty('transform')
  cloneSheet.style.removeProperty('transform-origin')
  cloneSheet.style.removeProperty('width')
  cloneSheet.style.removeProperty('max-width')
  cloneSheet.classList.remove(PRINT_COMPACT_CLASS)
  return { iframe, sheet: cloneSheet, wrapper: cloneWrapper }
}

/**
 * Measure the sheet at A4 printable width with print spacing, decide compact
 * density and zoom, and apply them to the live sheet. Returns the applied zoom
 * (1 = unchanged).
 */
export function applyOnePageFit(
  wrapper: HTMLElement | null,
  sheet: HTMLElement | null,
  targetHeightPx: number = ONE_PAGE_TARGET_HEIGHT_PX,
): number {
  return fitOnePage(wrapper, sheet, targetHeightPx).zoom
}

export function fitOnePage(
  wrapper: HTMLElement | null,
  sheet: HTMLElement | null,
  targetHeightPx: number = ONE_PAGE_TARGET_HEIGHT_PX,
): OnePageFitResult {
  const none: OnePageFitResult = { zoom: 1, compact: false, naturalHeight: 0, fittedHeight: 0, measuredInFrame: false }
  if (!wrapper || !sheet) return none
  resetOnePageFit(wrapper, sheet)

  let frame: MeasureFrame | null = null
  try {
    frame = createMeasureFrame(wrapper)
  } catch {
    frame = null
  }
  const measured = frame ? frame.sheet : sheet
  const measuredInFrame = !!frame

  try {
    const naturalHeight = sheetHeight(measured)
    let fittedHeight = naturalHeight
    let compact = false
    if (naturalHeight > targetHeightPx + 1) {
      measured.classList.add(PRINT_COMPACT_CLASS)
      compact = true
      fittedHeight = sheetHeight(measured)
    }
    const zoom = computePrintZoom(fittedHeight, targetHeightPx)

    if (compact) {
      sheet.classList.add(PRINT_COMPACT_CLASS)
      wrapper.setAttribute(COMPACT_ATTR, 'true')
    }
    if (zoom < 1) {
      sheet.style.setProperty('zoom', String(zoom))
      wrapper.setAttribute(FIT_ATTR, String(zoom))
    }
    // Never clip: make sure no stale fixed height / overflow remains on the wrapper.
    wrapper.style.removeProperty('height')
    wrapper.style.removeProperty('overflow')
    return { zoom, compact, naturalHeight, fittedHeight, measuredInFrame }
  } finally {
    frame?.iframe.remove()
  }
}
