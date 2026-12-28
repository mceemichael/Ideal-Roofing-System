/**
 * Enter-key navigation for the invoice form: pressing Enter in a field moves to
 * the next field (like Tab) instead of submitting / auto-saving the invoice.
 * Shift+Enter moves to the previous field.
 */

const FIELD_SELECTOR = 'input, select, textarea'

function isHiddenByCss(el: HTMLElement): boolean {
  const view = el.ownerDocument.defaultView
  let node: HTMLElement | null = el
  while (node) {
    if (node.hidden) return true
    if (view) {
      const style = view.getComputedStyle(node)
      if (style.display === 'none' || style.visibility === 'hidden') return true
    }
    node = node.parentElement
  }
  return false
}

/** Visible, enabled, tabbable input/select/textarea fields (never buttons). */
export function isEnterNavigableField(el: Element): el is HTMLElement {
  const tag = el.tagName
  if (tag !== 'INPUT' && tag !== 'SELECT' && tag !== 'TEXTAREA') return false
  const field = el as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
  if (tag === 'INPUT') {
    const type = ((field as HTMLInputElement).type || 'text').toLowerCase()
    if (['hidden', 'submit', 'button', 'reset', 'image'].includes(type)) return false
  }
  if (field.disabled) return false
  if (field.tabIndex < 0) return false
  if (el.closest('fieldset[disabled]')) return false
  if (isHiddenByCss(field)) return false
  return true
}

export function getEnterNavigableFields(form: HTMLElement): HTMLElement[] {
  return Array.from(form.querySelectorAll<HTMLElement>(FIELD_SELECTOR)).filter(isEnterNavigableField)
}

export interface EnterKeyLike {
  key: string
  shiftKey?: boolean
  ctrlKey?: boolean
  metaKey?: boolean
  altKey?: boolean
  isComposing?: boolean
  target: EventTarget | null
  currentTarget: EventTarget | null
  preventDefault: () => void
}

/**
 * Handles keydown on the invoice <form>. Returns true when the key was handled
 * (Enter on an input/select: default prevented and focus moved).
 * Textareas keep normal newlines; buttons keep their normal Enter behaviour.
 */
export function handleEnterMovesToNextField(e: EnterKeyLike): boolean {
  if (e.key !== 'Enter') return false
  if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return false
  const target = e.target as HTMLElement | null
  const form = e.currentTarget as HTMLElement | null
  if (!target || !form || typeof target.tagName !== 'string') return false
  if (target.tagName !== 'INPUT' && target.tagName !== 'SELECT') return false
  if (target.tagName === 'INPUT') {
    const type = ((target as HTMLInputElement).type || 'text').toLowerCase()
    if (['submit', 'button', 'reset', 'image', 'hidden'].includes(type)) return false
  }

  // Never submit the invoice form via Enter from a field.
  e.preventDefault()

  const fields = getEnterNavigableFields(form)
  const idx = fields.indexOf(target)
  if (idx === -1) return true
  const next = e.shiftKey ? fields[idx - 1] : fields[idx + 1]
  if (next) {
    next.focus()
    if (next.tagName === 'INPUT') {
      const input = next as HTMLInputElement
      const type = (input.type || 'text').toLowerCase()
      if (['text', 'search', 'tel', 'url', 'password', 'number'].includes(type)) {
        try {
          input.select()
        } catch {
          /* some input types do not support select() */
        }
      }
    }
  }
  return true
}
