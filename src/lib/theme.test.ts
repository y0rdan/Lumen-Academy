import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyTheme, currentTheme, readStoredTheme, setTheme, THEME_STORAGE_KEY } from './theme'

function stubBrowser(prefersDark: boolean) {
  const store = new Map<string, string>()
  const meta: Record<string, string> = { 'theme-color': '#fff', 'color-scheme': 'light' }
  const root = { dataset: {} as Record<string, string>, style: {} as Record<string, string> }
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
  })
  vi.stubGlobal('window', {
    matchMedia: () => ({ matches: prefersDark, addEventListener: () => undefined }),
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => true,
  })
  vi.stubGlobal('document', {
    documentElement: root,
    querySelector: (selector: string) => {
      const name = /name="([^"]+)"/.exec(selector)?.[1] ?? ''
      return { setAttribute: (_: string, value: string) => void (meta[name] = value) }
    },
  })
  return { store, meta, root }
}

describe('theme', () => {
  beforeEach(() => {
    vi.stubGlobal('Event', class {})
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('applies the theme to the document and browser chrome', () => {
    const { root, meta } = stubBrowser(false)
    applyTheme('dark')
    expect(root.dataset.theme).toBe('dark')
    expect(meta['color-scheme']).toBe('dark')
    expect(meta['theme-color']).not.toBe('#fff')
  })

  it('defaults to light even when the system prefers dark', () => {
    stubBrowser(true)
    expect(currentTheme()).toBe('light')
  })

  it('persists an explicit choice and ignores invalid stored values', () => {
    const { store } = stubBrowser(false)
    setTheme('dark')
    expect(readStoredTheme()).toBe('dark')
    expect(currentTheme()).toBe('dark')
    store.set(THEME_STORAGE_KEY, 'neon')
    expect(readStoredTheme()).toBeNull()
  })
})
