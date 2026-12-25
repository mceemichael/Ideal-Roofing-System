'use client'

import { useEffect } from 'react'

/**
 * Makes the browser suggest the Ideal Roofing file name (<Client>_PI_<Product>_<No> or
 * <Client>_Receipt_<Product>_<No>) when the page is printed / saved as PDF, because the
 * suggested PDF name comes from document.title. The previous title is restored on unmount.
 * beforeprint covers printing from the browser menu / Ctrl+P / mobile share-print.
 */
export function usePdfFilenameTitle(title: string | null | undefined) {
  useEffect(() => {
    if (!title) return
    const previous = document.title
    document.title = title
    const apply = () => {
      document.title = title
    }
    window.addEventListener('beforeprint', apply)
    return () => {
      window.removeEventListener('beforeprint', apply)
      document.title = previous
    }
  }, [title])
}

/** Call right before window.print(): some mobile browsers read document.title at that moment. */
export function applyPdfFilenameTitle(title: string | null | undefined) {
  if (title && typeof document !== 'undefined') document.title = title
}
