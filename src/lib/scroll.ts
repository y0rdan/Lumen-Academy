const ACTION_GAP = 16
const START_GAP = 10

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function scrollBehavior(): ScrollBehavior {
  return prefersReducedMotion() ? 'auto' : 'smooth'
}

function isNativeScroller(): boolean {
  return document.documentElement.classList.contains('native-app')
}

function isDisplayed(element: Element | null): element is HTMLElement {
  if (!(element instanceof HTMLElement)) return false
  const style = window.getComputedStyle(element)
  return style.display !== 'none' && style.visibility !== 'hidden'
}

export function getScrollY(): number {
  if (isNativeScroller()) {
    return document.body.scrollTop || 0
  }
  return window.scrollY || document.documentElement.scrollTop || document.body.scrollTop || 0
}

function scrollByDelta(delta: number, behavior: ScrollBehavior = scrollBehavior()): void {
  if (Math.abs(delta) < 2) return
  if (isNativeScroller()) {
    document.body.scrollBy({ top: delta, behavior })
    return
  }
  window.scrollBy({ top: delta, behavior })
}

export function getSafeViewport(): { top: number; bottom: number } {
  const visual = window.visualViewport
  const viewTop = visual?.offsetTop ?? 0
  const viewBottom = viewTop + (visual?.height ?? window.innerHeight)

  let top = viewTop
  const header = document.querySelector('.site-header')
  if (isDisplayed(header)) {
    top = Math.max(top, header.getBoundingClientRect().bottom)
  }

  let bottom = viewBottom
  const nav = document.querySelector('.mobile-bottom-nav')
  if (isDisplayed(nav)) {
    bottom = Math.min(bottom, nav.getBoundingClientRect().top)
  }

  return { top, bottom }
}

export function isActionVisible(element: HTMLElement, gap = ACTION_GAP): boolean {
  const { top, bottom } = getSafeViewport()
  const rect = element.getBoundingClientRect()
  return rect.top >= top + 4 && rect.bottom <= bottom - gap && rect.height > 0 && rect.width > 0
}

export function scrollActionIntoView(element: HTMLElement | null): void {
  if (!element) return
  if (isActionVisible(element)) return

  const { top, bottom } = getSafeViewport()
  const rect = element.getBoundingClientRect()
  const overflowBottom = rect.bottom - (bottom - ACTION_GAP)
  const overflowTop = top + START_GAP - rect.top

  if (overflowBottom > 1) {
    scrollByDelta(overflowBottom)
    return
  }
  if (overflowTop > 1) {
    scrollByDelta(-overflowTop)
  }
}

export function scrollAnchorToStart(element: HTMLElement | null): void {
  if (!element) {
    scrollPageToStart()
    return
  }
  const { top } = getSafeViewport()
  const rect = element.getBoundingClientRect()
  const delta = rect.top - top - START_GAP
  if (Math.abs(delta) < 3) return
  scrollByDelta(delta)
}

export function scrollQuestionToStart(element: HTMLElement | null): void {
  const scrolled = getScrollY()
  if (scrolled <= 2) return
  if (element) {
    const { top } = getSafeViewport()
    const rect = element.getBoundingClientRect()
    if (rect.top >= top - 2 && rect.top <= top + 56) return
  }
  scrollPageToStart()
}

export function scrollPageToStart(): void {
  if (getScrollY() <= 1) return
  const behavior = scrollBehavior()
  if (isNativeScroller()) {
    document.body.scrollTo({ top: 0, behavior })
    return
  }
  window.scrollTo({ top: 0, behavior })
}

export function afterPaint(callback: () => void): () => void {
  let cancelled = false
  const run = () => {
    if (!cancelled) callback()
  }
  const frame = window.requestAnimationFrame(() => {
    window.requestAnimationFrame(run)
  })
  const timer = window.setTimeout(run, 90)
  return () => {
    cancelled = true
    window.cancelAnimationFrame(frame)
    window.clearTimeout(timer)
  }
}
