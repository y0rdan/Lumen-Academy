const KEYBOARD_OPEN_PX = 80
const FIELD_GAP = 16

let nativeKeyboardHeight = 0
let restingHeight = 0
let started = false

export function keyboardInsetFromViewport(
  innerHeight: number,
  visualHeight: number,
  visualOffsetTop: number,
): number {
  return Math.max(0, Math.round(innerHeight - visualHeight - visualOffsetTop))
}

export function isTextField(target: EventTarget | null): target is HTMLElement {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  if (target.tagName === 'TEXTAREA' || target.tagName === 'SELECT') return true
  if (target.tagName !== 'INPUT') return false
  const type = (target as HTMLInputElement).type
  return !['button', 'checkbox', 'color', 'file', 'hidden', 'image', 'radio', 'range', 'reset', 'submit'].includes(type)
}

export function setNativeKeyboardHeight(height: number): void {
  nativeKeyboardHeight = Math.max(0, Math.round(height))
  syncKeyboardViewport()
}

function visualBox(): { top: number; height: number; bottom: number } {
  const visual = window.visualViewport
  const top = visual?.offsetTop ?? 0
  const height = visual?.height ?? window.innerHeight
  return { top, height, bottom: top + height }
}

function applyViewportVars(): boolean {
  const box = visualBox()
  if (!restingHeight) restingHeight = window.innerHeight
  const visualInset = keyboardInsetFromViewport(window.innerHeight, box.height, box.top)
  const nativeOverlay = nativeKeyboardHeight > 0 && window.innerHeight >= restingHeight - 40 && visualInset < 40
  const inset = nativeOverlay ? nativeKeyboardHeight : Math.max(visualInset, nativeKeyboardHeight > 0 ? visualInset : 0)
  const focused = isTextField(document.activeElement)
  const open = nativeKeyboardHeight > 0 || visualInset >= KEYBOARD_OPEN_PX || (focused && visualInset >= 40)
  if (!open) restingHeight = window.innerHeight
  const visibleHeight = nativeOverlay ? Math.max(160, window.innerHeight - nativeKeyboardHeight) : box.height
  const root = document.documentElement
  root.style.setProperty('--vv-height', `${Math.round(visibleHeight)}px`)
  root.style.setProperty('--vv-offset-top', `${Math.round(box.top)}px`)
  root.style.setProperty('--keyboard-inset', `${Math.max(0, inset)}px`)
  root.classList.toggle('keyboard-open', open)
  return open
}

function scrollParent(element: HTMLElement): HTMLElement | Window {
  let node: HTMLElement | null = element.parentElement
  while (node && node !== document.body && node !== document.documentElement) {
    const style = window.getComputedStyle(node)
    const overflowY = style.overflowY
    if ((overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay') && node.scrollHeight > node.clientHeight + 1) {
      return node
    }
    node = node.parentElement
  }
  if (document.documentElement.classList.contains('native-app')) return document.body
  return window
}

export function revealFocusedField(element: HTMLElement | null = document.activeElement instanceof HTMLElement ? document.activeElement : null): void {
  if (!element || !isTextField(element)) return
  const box = visualBox()
  const visibleHeight = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--vv-height')) || box.height
  let top = box.top + 12
  const header = document.querySelector('.site-header')
  if (header instanceof HTMLElement) {
    const style = window.getComputedStyle(header)
    if (style.display !== 'none' && style.visibility !== 'hidden') {
      top = Math.max(top, header.getBoundingClientRect().bottom + 8)
    }
  }
  const bottom = box.top + visibleHeight - FIELD_GAP
  const rect = element.getBoundingClientRect()
  const available = bottom - top
  let delta = 0
  if (rect.height >= available - 8) {
    delta = rect.top - top
  } else if (rect.bottom > bottom) {
    delta = rect.bottom - bottom
  } else if (rect.top < top) {
    delta = rect.top - top
  }
  if (Math.abs(delta) < 2) return
  const parent = scrollParent(element)
  if (parent === window) window.scrollBy({ top: delta, behavior: 'auto' })
  else parent.scrollBy({ top: delta, behavior: 'auto' })
}

export function syncKeyboardViewport(): void {
  if (typeof window === 'undefined') return
  applyViewportVars()
  revealFocusedField()
}

export function initKeyboardAvoidance(): void {
  if (typeof window === 'undefined' || started) return
  started = true
  const update = () => syncKeyboardViewport()
  window.visualViewport?.addEventListener('resize', update)
  window.visualViewport?.addEventListener('scroll', update)
  window.addEventListener('resize', update)
  document.addEventListener('focusin', (event) => {
    if (!isTextField(event.target)) return
    update()
    window.setTimeout(update, 60)
    window.setTimeout(update, 280)
    window.setTimeout(update, 500)
  })
  document.addEventListener('focusout', () => {
    window.setTimeout(update, 80)
  })
  update()
}
