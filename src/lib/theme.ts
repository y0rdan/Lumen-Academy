export type Theme = 'light' | 'dark'

export const THEME_STORAGE_KEY = 'lumen-academy.theme'
export const THEME_EVENT = 'lumen-academy:theme'
const THEME_COLORS: Record<Theme, string> = { light: '#efe6d6', dark: '#17140f' }

function isTheme(value: unknown): value is Theme {
  return value === 'light' || value === 'dark'
}

export function readStoredTheme(): Theme | null {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY)
    return isTheme(raw) ? raw : null
  } catch {
    return null
  }
}

export function systemTheme(): Theme {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export function currentTheme(): Theme {
  if (typeof document !== 'undefined') {
    const applied = document.documentElement.dataset.theme
    if (isTheme(applied)) return applied
  }
  return readStoredTheme() ?? systemTheme()
}

export function applyTheme(theme: Theme): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  root.dataset.theme = theme
  root.style.colorScheme = theme
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLORS[theme])
  document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', theme)
}

export function initTheme(): void {
  applyTheme(readStoredTheme() ?? systemTheme())
  if (typeof window === 'undefined') return
  window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (!readStoredTheme()) {
      applyTheme(systemTheme())
      window.dispatchEvent(new Event(THEME_EVENT))
    }
  })
}

export function setTheme(theme: Theme): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme)
  } catch {
    // The choice still applies for this session if storage is blocked.
  }
  applyTheme(theme)
  window.dispatchEvent(new Event(THEME_EVENT))
}

export function subscribeTheme(listener: () => void): () => void {
  window.addEventListener(THEME_EVENT, listener)
  return () => window.removeEventListener(THEME_EVENT, listener)
}
