import type { ReactNode } from 'react'
import { cx } from '../lib/cx'
import type { DeckSource } from '../types'
import { t, type MessageKey } from '../i18n'
import type { Locale } from '../types'

export const primaryBtn = 'btn btn-primary'
export const secondaryBtn = 'btn btn-secondary'
export const inkBtn = 'btn btn-ink'
export const ghostBtn = 'btn btn-ghost'

export function Logo({ className = 'h-8 w-8' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="#0E1626" />
      <path
        d="M16 4.8 25.2 8.6v7.4c0 5.2-3.7 9.2-9.2 10.8-5.5-1.6-9.2-5.6-9.2-10.8V8.6Z"
        fill="none"
        stroke="#22D3EE"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <path
        d="M8.2 17.2h3.4l1.7-3.8 2.6 7.2 1.8-3.4h6.1"
        fill="none"
        stroke="#22D3EE"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function CertBadge({ code }: { code: string }) {
  if (!code) return null
  return (
    <span data-testid="cert-badge" className="font-mono text-[0.7rem] font-medium uppercase tracking-[0.2em] text-primary">
      {code}
    </span>
  )
}

export function FlameIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true" fill="currentColor">
      <path d="M12.2 2.2c.4 2.2-.4 3.7-1.4 5-1 .1-2.8 1.1-3.6 3.2-.7 1.8-.2 3.4.6 4.4-1.6-.5-3.3-2-3.3-4.6 0-3.2 2.6-5.8 4.4-7.4.6 1.5 1.5 2.2 2.1 2.4.1-1.1.4-2.1.8-3zm.4 7.2c2.2.2 4.6 1.8 4.6 5.1 0 3.3-2.6 6-5.8 6s-5.6-2.6-5.6-5.7c0-2.6 1.6-4.4 3.2-5.5.7 1.5 2 2.1 3.6 2.1z" />
    </svg>
  )
}

export function CheckIcon() {
  return (
    <svg viewBox="0 0 20 20" className="mt-0.5 h-4 w-4 shrink-0 text-pine" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M4 10.5 8 14l8-8" />
    </svg>
  )
}

export function sourceKey(source: DeckSource): MessageKey {
  if (source === 'starter') return 'starter'
  if (source === 'pdf') return 'sourcePdf'
  if (source === 'txt') return 'sourceTxt'
  if (source === 'youtube') return 'sourceYoutube'
  if (source === 'test') return 'sourceTest'
  return 'sourceNotes'
}

export function Field({
  label,
  children,
  hint,
}: {
  label: string
  children: ReactNode
  hint?: string
}) {
  return (
    <label className="block">
      <span className="text-sm font-semibold">{label}</span>
      {hint ? <span className="mt-1 block text-sm text-muted">{hint}</span> : null}
      <div className="mt-2">{children}</div>
    </label>
  )
}

export const fieldClass =
  'w-full rounded-2xl border border-line bg-card px-4 py-3 text-base outline-none ring-ember/30 placeholder:text-muted/70 focus:ring-2'

export function LanguageName({ locale, short = false }: { locale: Locale; short?: boolean }) {
  if (short) return locale === 'es' ? 'ES' : 'EN'
  return t(locale, locale === 'es' ? 'langSpanish' : 'langEnglish')
}

export function Pill({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span className={cx('inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold', className)}>
      {children}
    </span>
  )
}
