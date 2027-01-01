'use client'

import { useCallback, useEffect, useRef } from 'react'
import { applyOnePageFit, resetOnePageFit } from '@/lib/staff/print-one-page'

/**
 * Keeps a print sheet on one A4 page. Scaling is applied only while printing
 * (beforeprint / print media / just before window.print()) and removed again
 * afterwards (afterprint), so the on-screen view stays full size and readable.
 */
export function useOnePagePrint<
  W extends HTMLElement = HTMLDivElement,
  S extends HTMLElement = HTMLElement,
>() {
  const wrapperRef = useRef<W | null>(null)
  const sheetRef = useRef<S | null>(null)

  const fit = useCallback(() => {
    applyOnePageFit(wrapperRef.current, sheetRef.current)
  }, [])

  const reset = useCallback(() => {
    resetOnePageFit(wrapperRef.current, sheetRef.current)
  }, [])

  /** Call from the Print / Save as PDF button. */
  const printNow = useCallback(() => {
    fit()
    window.print()
  }, [fit, reset])

  useEffect(() => {
    const mql = typeof window.matchMedia === 'function' ? window.matchMedia('print') : null
    const onChange = (e: MediaQueryListEvent) => {
      if (e.matches) fit()
      else reset()
    }
    const onResize = () => {
      if (mql?.matches) fit()
    }
    window.addEventListener('beforeprint', fit)
    window.addEventListener('afterprint', reset)
    window.addEventListener('resize', onResize)
    mql?.addEventListener?.('change', onChange)
    // Images (logo, stamp) can change the height after first paint.
    const imgs = Array.from(sheetRef.current?.querySelectorAll('img') ?? [])
    const onImg = () => {
      if (mql?.matches) fit()
    }
    imgs.forEach((img) => img.addEventListener('load', onImg))
    if (mql?.matches) fit()
    return () => {
      window.removeEventListener('beforeprint', fit)
      window.removeEventListener('afterprint', reset)
      window.removeEventListener('resize', onResize)
      mql?.removeEventListener?.('change', onChange)
      imgs.forEach((img) => img.removeEventListener('load', onImg))
      reset()
    }
  }, [fit, reset])

  return { wrapperRef, sheetRef, printNow }
}
