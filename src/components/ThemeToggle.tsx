import { useSyncExternalStore } from 'react'
import { t } from '../i18n'
import { currentTheme, setTheme, subscribeTheme } from '../lib/theme'
import { useApp } from '../state/AppState'

const SUN = 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4'
const MOON = 'M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5a8.5 8.5 0 1 0 10.7 10.7z'

export function ThemeToggle() {
  const app = useApp()
  const theme = useSyncExternalStore(subscribeTheme, currentTheme, () => 'light' as const)
  const dark = theme === 'dark'
  const label = t(app.locale, dark ? 'themeToLight' : 'themeToDark')
  return (
    <button
      type="button"
      className="btn btn-secondary theme-toggle"
      data-testid="theme-toggle"
      aria-label={label}
      title={label}
      onClick={() => setTheme(dark ? 'light' : 'dark')}
    >
      <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d={dark ? SUN : MOON} />
      </svg>
    </button>
  )
}
