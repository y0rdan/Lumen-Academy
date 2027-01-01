/**
 * Module overview: Shared application shell. It provides global navigation, responsive layout, and common page-level UI structure.
 */

import { useEffect, useId, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { t, type MessageKey } from '../i18n'
import { addDays, todayISO, visibleStreak } from '../lib/dates'
import { cx } from '../lib/cx'
import { isNativeApp } from '../lib/native'
import { useApp } from '../state/AppState'
import { AuthModal } from './AuthModal'
import { MotionToggle } from './MotionToggle'
import { ThemeToggle } from './ThemeToggle'
import { UpgradeModal } from './UpgradeModal'
import { FlameIcon, Logo } from './ui'

type ItemId = 'create' | 'sets' | 'exam' | 'guide' | 'drills' | 'cards' | 'readiness' | 'test'
type IconName = ItemId | 'home' | 'profile' | 'menu' | 'close'

const ICONS: Record<IconName, string> = {
  home: 'M3.5 10.5 12 4l8.5 6.5M5.5 9.5V20h13V9.5M9.5 20v-6h5v6',
  profile: 'M20 21a8 8 0 0 0-16 0M12 13a4 4 0 1 0 0-8 4 4 0 0 0 0 8',
  create: 'M12 5v14M5 12h14',
  sets: 'M4 7h16M4 12h16M4 17h10',
  exam: 'M7 3.5h10v17H7zM9.5 8h5M9.5 12h5M9.5 16h3',
  guide: 'M6 4h8.5L18 7.5V20H6zM9 11h6M9 15h6',
  drills: 'M12 3.5 14.2 8l4.8.6-3.5 3.3.9 4.8L12 14.6 7.6 16.7l.9-4.8L5 8.6 9.8 8z',
  cards: 'M8 6h11v13H8zM5 9v11h11',
  readiness: 'M4 19V5M4 19h16M8 15l3-4 3 2 4-6',
  test: 'M7 3.5h10v17H7zM9.5 8h5M9.5 12h5',
  menu: 'M4 7h16M4 12h16M4 17h16',
  close: 'M6 6l12 12M18 6 6 18',
}

function Icon({ name, className = 'h-5 w-5' }: { name: IconName; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={cx(className, 'shrink-0')} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={ICONS[name]} />
    </svg>
  )
}

function pageKey(pathname: string): MessageKey {
  if (pathname.startsWith('/profile')) return 'navProfile'
  if (pathname.startsWith('/demo')) return 'navDemo'
  if (pathname.startsWith('/create')) return 'navCreate'
  if (pathname === '/exam' || pathname.endsWith('/exam')) return 'navExam'
  if (pathname === '/guide' || pathname.endsWith('/guide')) return 'navGuide'
  if (pathname.startsWith('/drills')) return 'navDrills'
  if (pathname.startsWith('/readiness')) return 'navReadiness'
  if (pathname.startsWith('/test')) return 'navTest'
  if (pathname.startsWith('/flashcards') || pathname.startsWith('/review') || /\/(study|quiz)$/.test(pathname)) return 'navFlashcards'
  return 'navSets'
}

function isItemActive(pathname: string, id: ItemId): boolean {
  if (id === 'sets') return pathname === '/'
  if (id === 'create') return pathname.startsWith('/create')
  if (id === 'exam') return pathname === '/exam' || pathname.endsWith('/exam')
  if (id === 'guide') return pathname === '/guide' || pathname.endsWith('/guide')
  if (id === 'drills') return pathname.startsWith('/drills')
  if (id === 'readiness') return pathname.startsWith('/readiness')
  if (id === 'test') return pathname.startsWith('/test')
  return pathname.startsWith('/flashcards') || pathname.startsWith('/review') || /\/(study|quiz)$/.test(pathname)
}

export function Layout() {
  const app = useApp()
  const location = useLocation()
  const titleId = useId()
  const closeRef = useRef<HTMLButtonElement>(null)
  const menuTriggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(true)
  const resetOpened = useRef(false)
  const today = todayISO()
  const streak = visibleStreak(app.progress, today)
  const studiedToday = app.progress.lastStudyDate === today
  const atRisk = app.progress.lastStudyDate === addDays(today, -1)
  const missed = app.progress.missed?.length ?? 0
  const deckMatch = location.pathname.match(/^\/deck\/([^/]+)/)
  const deckId = deckMatch ? decodeURIComponent(deckMatch[1]) : null
  const items: Array<{ id: ItemId; to: string; label: MessageKey; badge?: number }> = [
    { id: 'create', to: '/create', label: 'navCreate' },
    { id: 'sets', to: '/', label: 'navSets' },
    { id: 'exam', to: deckId ? `/deck/${deckId}/exam` : '/exam', label: 'navExam' },
    { id: 'guide', to: deckId ? `/deck/${deckId}/guide` : '/guide', label: 'navGuide' },
    { id: 'drills', to: '/drills', label: 'navDrills', badge: missed },
    { id: 'readiness', to: '/readiness', label: 'navReadiness' },
    { id: 'test', to: '/test', label: 'navTest' },
    { id: 'cards', to: deckId ? `/deck/${deckId}/study` : '/flashcards', label: 'navFlashcards' },
  ]

  useEffect(() => {
    document.documentElement.lang = app.locale === 'es' ? 'es' : 'en'
    document.title = app.locale === 'es' ? 'Lumen — Aprende, estudia y practica' : 'Lumen — Learn, study, and practice'
  }, [app.locale])

  useEffect(() => {
    if (location.pathname !== '/reset' || resetOpened.current) return
    resetOpened.current = true
    const token = new URLSearchParams(location.search).get('token') ?? ''
    app.openAuth('reset', token)
  }, [location.pathname, location.search, app])

  useEffect(() => {
    setMenuOpen(false)
  }, [location.pathname, location.hash])

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const target = location.hash ? document.getElementById(location.hash.slice(1)) : null
      if (target) {
        target.scrollIntoView()
      } else {
        document.documentElement.scrollTop = 0
        document.body.scrollTop = 0
        window.scrollTo(0, 0)
      }
    })
    return () => window.cancelAnimationFrame(frame)
  }, [location.pathname, location.hash])

  useEffect(() => {
    if (!menuOpen) return
    closeRef.current?.focus()
    const drawer = menuRef.current
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false)
        return
      }
      if (event.key !== 'Tab' || !menuRef.current) return
      const focusable = menuRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
      )
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (!first || !last) {
        event.preventDefault()
      } else if (event.shiftKey && (document.activeElement === first || !menuRef.current.contains(document.activeElement))) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && (document.activeElement === last || !menuRef.current.contains(document.activeElement))) {
        event.preventDefault()
        first.focus()
      }
    }
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = previous
      window.removeEventListener('keydown', onKey)
      if (drawer?.contains(document.activeElement)) menuTriggerRef.current?.focus()
    }
  }, [menuOpen])

  const menu = (compact: boolean) => (
    <ul className="space-y-1">
      {items.map((item) => {
        const active = isItemActive(location.pathname, item.id)
        return (
          <li key={item.id}>
            <NavLink
              to={item.to}
              end={item.id === 'sets'}
              data-testid={`nav-${item.id}`}
              title={t(app.locale, item.label)}
              aria-current={active ? 'page' : undefined}
              className={cx(
                'nav-link flex min-h-11 items-center gap-3 px-3 py-2 text-left text-sm font-semibold leading-snug',
                compact && 'justify-center px-0',
              )}
              onClick={() => setMenuOpen(false)}
            >
              <Icon name={item.id} />
              {compact ? <span className="sr-only">{t(app.locale, item.label)}</span> : <span className="min-w-0 flex-1 whitespace-normal break-words">{t(app.locale, item.label)}</span>}
              {!compact && item.badge ? (
                <span className="count-pill">
                  {item.badge}
                  <span className="sr-only">{t(app.locale, 'missedBadge', { count: item.badge })}</span>
                </span>
              ) : null}
              {compact && item.badge ? <span className="sr-only">{t(app.locale, 'missedBadge', { count: item.badge })}</span> : null}
            </NavLink>
          </li>
        )
      })}
    </ul>
  )

  if (!app.ready) {
    return (
      <div className="loading-screen grid min-h-screen place-items-center px-6">
        <div className="text-center">
          <Logo className="loading-mark mx-auto h-12 w-12" />
          <p className="wordmark mt-4 text-3xl">Lumen</p>
          {!app.error ? <div className="loading-shimmer mx-auto mt-4 h-2 w-36 rounded-full" aria-hidden="true" /> : null}
          <p className="mt-2 text-sm text-muted">{app.error ? t(app.locale, 'loadError') : t(app.locale, 'loading')}</p>
          {app.error ? (
            <button type="button" className="mt-4 text-sm font-semibold text-ember" onClick={app.reload}>
              {t(app.locale, 'retry')}
            </button>
          ) : null}
        </div>
      </div>
    )
  }

  return (
    <div className={cx('min-h-screen lg:grid', collapsed ? 'lg:grid-cols-[4.75rem_minmax(0,1fr)]' : 'lg:grid-cols-[256px_minmax(0,1fr)]')}>
      <aside className={cx('sidebar sticky top-0 hidden h-dvh flex-col border-r border-line px-3 py-4 lg:flex', collapsed && 'w-auto px-2')} aria-label={t(app.locale, 'navLabel')}>
        <NavLink to="/" className={cx('flex min-h-11 items-center gap-2 rounded-2xl px-2', collapsed && 'justify-center px-0')} onClick={() => setMenuOpen(false)}>
          <Logo />
          {collapsed ? <span className="sr-only">Lumen</span> : <span className="wordmark text-[1.35rem]">Lumen</span>}
        </NavLink>
        <nav className="mt-4 min-h-0 flex-1 overflow-y-auto" data-testid="desktop-nav">
          {menu(collapsed)}
        </nav>
        <div className={cx('mt-3 space-y-2 border-t border-line pt-3', collapsed && 'flex flex-col items-center')}>
          <p className={cx('flex min-h-11 items-center gap-2 rounded-2xl px-3 text-sm font-semibold', collapsed && 'justify-center px-0')} title={t(app.locale, 'dayStreak', { count: streak })}>
            <FlameIcon />
            {collapsed ? <span className="sr-only">{t(app.locale, 'dayStreak', { count: streak })}</span> : <span>{t(app.locale, 'dayStreak', { count: streak })}</span>}
          </p>
          <div className={cx('grid grid-cols-2 gap-1', collapsed && 'grid-cols-1')}>
            {(['en', 'es'] as const).map((locale) => (
              <button
                key={locale}
                type="button"
                className={cx('btn btn-secondary min-h-11 px-2', app.locale === locale && 'border-primary bg-primary text-[#041018]')}
                aria-pressed={app.locale === locale}
                onClick={() => app.setLanguage(locale)}
              >
                {locale === 'en' ? 'EN' : 'ES'}
                <span className="sr-only">{locale === 'en' ? 'English' : 'Español'}</span>
              </button>
            ))}
          </div>
          <MotionToggle compact={collapsed} />
          {app.session.mode === 'account' ? (
            <NavLink to="/profile" className="btn btn-secondary w-full">
              {collapsed ? <span className="sr-only">{t(app.locale, 'navProfile')}</span> : t(app.locale, 'navProfile')}
            </NavLink>
          ) : (
            <button type="button" className="btn btn-secondary w-full" onClick={() => app.openAuth('signin')}>
              {collapsed ? <span className="sr-only">{t(app.locale, 'navAccount')}</span> : t(app.locale, 'signIn')}
            </button>
          )}
          {!collapsed && app.plan !== 'pro' && !isNativeApp() ? (
            <button type="button" className="btn btn-ink w-full" onClick={() => app.openUpgrade()}>
              {t(app.locale, 'pro')}
            </button>
          ) : null}
          <button type="button" className="btn btn-ghost w-full" aria-pressed={collapsed} onClick={() => setCollapsed((value) => !value)}>
            {collapsed ? <span className="sr-only">{t(app.locale, 'sidebarExpand')}</span> : t(app.locale, 'sidebarCollapse')}
            {collapsed ? <Icon name="menu" /> : null}
          </button>
        </div>
      </aside>

      <div className="min-w-0">
        <header className="site-header sticky top-0 z-30 border-b border-line/80 bg-paper/90 backdrop-blur-md" data-testid="top-bar">
          <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-40 focus:rounded-full focus:bg-card focus:px-3 focus:py-2">
            {t(app.locale, 'skip')}
          </a>
          <div className="flex min-h-14 items-center gap-2 px-3 py-2">
            <NavLink to="/" className="flex shrink-0 items-center gap-2 rounded-full lg:hidden" aria-label="Lumen">
              <Logo />
              <span className="wordmark text-lg">Lumen</span>
            </NavLink>
            <div className="ml-auto flex items-center gap-2">
              <NavLink to="/demo" className="btn btn-secondary btn-compact" data-testid="demo-button">
                {t(app.locale, 'navDemo')}
              </NavLink>
              <ThemeToggle />
            </div>
          </div>
        </header>

        <nav className="mobile-bottom-nav lg:hidden" aria-label={t(app.locale, 'navLabel')}>
          <NavLink to="/" end className="mobile-bottom-item">
            <Icon name="home" className="mobile-bottom-icon" />
            <span>{t(app.locale, 'navHome')}</span>
          </NavLink>
          <NavLink to="/create" className="mobile-bottom-item">
            <Icon name="create" className="mobile-bottom-icon" />
            <span>{t(app.locale, 'navCreate')}</span>
          </NavLink>
          <NavLink to="/flashcards" className="mobile-bottom-item">
            <Icon name="cards" className="mobile-bottom-icon" />
            <span>{t(app.locale, 'navFlashcards')}</span>
          </NavLink>
          <NavLink to="/exam" className="mobile-bottom-item">
            <Icon name="exam" className="mobile-bottom-icon" />
            <span>{t(app.locale, 'navExam')}</span>
          </NavLink>
          {app.session.mode === 'account' ? (
            <NavLink to="/profile" className="mobile-bottom-item">
              <Icon name="profile" className="mobile-bottom-icon" />
              <span>{t(app.locale, 'navProfile')}</span>
            </NavLink>
          ) : (
            <button type="button" className="mobile-bottom-item" onClick={() => app.openAuth('signin')}>
              <Icon name="profile" className="mobile-bottom-icon" />
              <span>{t(app.locale, 'signIn')}</span>
            </button>
          )}
        </nav>

        {menuOpen ? (
          <div className="fixed inset-0 z-40 lg:hidden">
            <button type="button" tabIndex={-1} className="nav-scrim absolute inset-0 bg-black/55" aria-label={t(app.locale, 'menuClose')} onClick={() => setMenuOpen(false)} />
            <div
              ref={menuRef}
              id="site-menu"
              role="dialog"
              aria-modal="true"
              aria-labelledby={titleId}
              data-testid="nav-drawer"
              className="nav-drawer absolute inset-y-0 right-0 flex flex-col bg-paper shadow-2xl"
            >
              <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
                <p className="flex items-center gap-2"><Logo className="h-8 w-8" /><span className="wordmark text-2xl">Lumen</span></p>
                <button ref={closeRef} type="button" className="btn btn-secondary btn-compact" onClick={() => setMenuOpen(false)}>
                  <Icon name="close" />
                  {t(app.locale, 'menuClose')}
                </button>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
                <nav aria-label={t(app.locale, 'navLabel')}>{menu(false)}</nav>
                <div className="mt-4 space-y-2 border-t border-line pt-4">
                  <p className="px-3 text-xs font-semibold uppercase tracking-[0.14em] text-muted">{t(app.locale, 'accountSection')}</p>
                  {app.session.mode === 'account' ? (
                    <Link to="/profile" className="btn btn-secondary w-full" onClick={() => setMenuOpen(false)}>
                      {t(app.locale, 'navProfile')}
                    </Link>
                  ) : (
                    <button type="button" className="btn btn-secondary w-full" onClick={() => { setMenuOpen(false); app.openAuth('signin') }}>
                      {t(app.locale, 'signIn')}
                    </button>
                  )}
                  {app.plan !== 'pro' && !isNativeApp() ? (
                    <>
                      <button type="button" className="btn btn-secondary w-full" onClick={() => { setMenuOpen(false); app.openUpgrade() }}>
                        {t(app.locale, 'navPlans')}
                      </button>
                      <button type="button" className="btn btn-ink w-full" onClick={() => { setMenuOpen(false); app.openUpgrade() }}>
                        {t(app.locale, 'pro')}
                      </button>
                    </>
                  ) : null}
                  <div role="group" aria-label={t(app.locale, 'langLabel')} className="grid grid-cols-2 gap-2">
                    {(['en', 'es'] as const).map((locale) => (
                      <button
                        key={locale}
                        type="button"
                        className={cx('btn btn-secondary', app.locale === locale && 'border-primary bg-primary text-[#041018]')}
                        aria-pressed={app.locale === locale}
                        onClick={() => app.setLanguage(locale)}
                      >
                        {locale === 'en' ? 'English' : 'Español'}
                      </button>
                    ))}
                  </div>
                  <MotionToggle />
                  <p className="flex min-h-11 items-center gap-2 px-3 text-sm font-semibold">
                    <FlameIcon />
                    {t(app.locale, 'dayStreak', { count: streak })}
                    <span className="sr-only">{studiedToday ? t(app.locale, 'streakDone') : atRisk ? t(app.locale, 'streakKeep') : t(app.locale, 'streakStart')}</span>
                  </p>
                </div>
              </div>
            </div>
          </div>
        ) : null}

        <main id="main" className="mobile-page-content page-wide mx-auto min-w-0 max-w-7xl px-4 pt-5 lg:pt-8">
          <h1 id={titleId} className="mb-6 text-center text-xl font-bold tracking-tight text-ink sm:text-2xl">
            {t(app.locale, pageKey(location.pathname))}
          </h1>
          {app.notice ? (
            <p className="banner banner-ok mb-4" role="status">
              {app.notice.startsWith('partial:')
                ? t(app.locale, 'guestSyncPartial', {
                    imported: Number(app.notice.split(':')[1] ?? 0),
                    skipped: Number(app.notice.split(':')[2] ?? 0),
                  })
                : t(app.locale, 'guestSyncNote')}
              <button type="button" className="ml-3 font-semibold underline" onClick={app.clearNotice}>
                {t(app.locale, 'close')}
              </button>
            </p>
          ) : null}
          <div key={location.pathname} className="page-view">
            <Outlet />
          </div>
          <footer className="mt-12 border-t border-line pt-6 text-sm text-muted">
            <p>
              {app.session.mode === 'account' && app.session.email
                ? t(app.locale, 'signedInLine', { email: app.session.email })
                : app.session.mode === 'supabase' && app.session.email
                  ? `${t(app.locale, 'supabaseAccount')} · ${app.session.email}`
                  : t(app.locale, 'accountLine')}
              {' · '}
              {app.mode === 'account' ? t(app.locale, 'storageAccount') : app.mode === 'supabase' ? t(app.locale, 'storageSupabase') : t(app.locale, 'storageLocal')}
            </p>
            <p className="mt-3 flex flex-wrap gap-x-4 gap-y-2">
              <Link className="font-semibold text-ink underline decoration-line underline-offset-4" to="/legal/terms">
                {t(app.locale, 'terms')}
              </Link>
              <Link className="font-semibold text-ink underline decoration-line underline-offset-4" to="/legal/privacy">
                {t(app.locale, 'privacy')}
              </Link>
              <Link className="font-semibold text-ink underline decoration-line underline-offset-4" to="/legal/refunds">
                {t(app.locale, 'refunds')}
              </Link>
            </p>
            <p className="mt-2 max-w-xl">{t(app.locale, 'footer')}</p>
          </footer>
        </main>
      </div>
      <UpgradeModal />
      <AuthModal />
    </div>
  )
}
