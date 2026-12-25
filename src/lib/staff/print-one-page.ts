/**
 * Auto-fit Proforma Invoices / E-Receipts onto a single A4 printed page.
 *
 * The pure math lives in computeOnePageScale() so it can be unit-tested.
 * applyOnePageFit() / resetOnePageFit() are DOM helpers used by the
 * useOnePagePrint() hook in src/components/staff/useOnePagePrint.ts.
 */

/** CSS px per mm at the standard 96dpi reference. */
export const CSS_PX_PER_MM = 96 / 25.4

/** @page margin used for staff prints (see staff.css). */
export const PRINT_PAGE_MARGIN_MM = 6

/** A4 portrait height. */
export const A4_HEIGHT_MM = 297

/**
 * Target printable height: 281mm. A4 minus 2 x 6mm margins is 285mm; the extra
 * 4mm absorbs browser rounding, borders and sub-pixel layout so the sheet can
 * never spill onto a second page.
 */
export const ONE_PAGE_TARGET_HEIGHT_MM = 281

export const ONE_PAGE_TARGET_HEIGHT_PX = ONE_PAGE_TARGET_HEIGHT_MM * CSS_PX_PER_MM

/** Never shrink below this (keeps text readable); ~45 line items still fit. */
export const MIN_ONE_PAGE_SCALE = 0.4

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

const FIT_ATTR = 'data-print-fit-scale'

function clearSheetStyles(sheet: HTMLElement) {
  sheet.style.removeProperty('transform')
  sheet.style.removeProperty('transform-origin')
  sheet.style.removeProperty('width')
  sheet.style.removeProperty('max-width')
}

function clearWrapperStyles(wrapper: HTMLElement) {
  wrapper.style.removeProperty('height')
  wrapper.style.removeProperty('overflow')
  wrapper.style.removeProperty('width')
  wrapper.removeAttribute(FIT_ATTR)
}

/** Remove any fit scaling (after printing, so the screen view is unchanged). */
export function resetOnePageFit(wrapper: HTMLElement | null, sheet: HTMLElement | null) {
  if (sheet) clearSheetStyles(sheet)
  if (wrapper) clearWrapperStyles(wrapper)
}

function sheetHeight(sheet: HTMLElement): number {
  return Math.max(sheet.scrollHeight, sheet.offsetHeight, sheet.getBoundingClientRect().height)
}

/**
 * Measure the sheet and, if it is taller than one printable A4 page, scale it
 * down with transform: scale() (supported by Chrome, Safari/iOS and Firefox).
 * The wrapper is clipped to the scaled height so the layout box is exactly one
 * page tall. Returns the applied scale (1 = unchanged).
 */
export function applyOnePageFit(
  wrapper: HTMLElement | null,
  sheet: HTMLElement | null,
  targetHeightPx: number = ONE_PAGE_TARGET_HEIGHT_PX,
): number {
  if (!wrapper || !sheet) return 1
  resetOnePageFit(wrapper, sheet)

  const natural = sheetHeight(sheet)
  let scale = computeOnePageScale(natural, targetHeightPx)
  if (scale >= 1) return 1

  // Lay the sheet out wider so that after scaling it fills the page width.
  sheet.style.setProperty('max-width', 'none')
  sheet.style.setProperty('width', 'calc(100% / ' + scale + ')')
  // Wider layout can reflow text; re-measure and recompute (bounded iterations).
  let height = sheetHeight(sheet)
  for (let i = 0; i < 3; i++) {
    const next = computeOnePageScale(height, targetHeightPx)
    if (next >= scale) break
    scale = next
    sheet.style.setProperty('width', 'calc(100% / ' + scale + ')')
    height = sheetHeight(sheet)
  }
  if (scale >= 1) {
    resetOnePageFit(wrapper, sheet)
    return 1
  }

  sheet.style.setProperty('transform-origin', 'top left')
  sheet.style.setProperty('transform', 'scale(' + scale + ')')
  wrapper.style.setProperty('width', '100%')
  wrapper.style.setProperty('height', Math.floor(height * scale) + 'px')
  wrapper.style.setProperty('overflow', 'hidden')
  wrapper.setAttribute(FIT_ATTR, String(scale))
  return scale
}
