import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CheckIcon, Pill, inkBtn, primaryBtn, secondaryBtn, sourceKey } from '../components/ui'
import { t } from '../i18n'
import { todayISO, visibleStreak } from '../lib/dates'
import { freeDeckUsage } from '../lib/limits'
import { priceCards } from '../lib/pricing'
import { countDue } from '../lib/stats'
import { cx } from '../lib/cx'
import { useApp } from '../state/AppState'
import type { Deck } from '../types'

const freeFeatures = ['freeFeature1', 'freeFeature2', 'freeFeature3', 'freeFeature4'] as const

function deckProgress(deck: Deck, progress: { examAttempts?: { deckId: string | null }[]; quizAttempts: { deckId: string | null }[]; masteredIds?: string[] }, today: string) {
  const due = deck.cards.filter((card) => card.due <= today).length
  const studied = (progress.masteredIds ?? []).filter((id) => id.startsWith(`${deck.id}:`)).length
  const attempts = [...(progress.examAttempts ?? []), ...progress.quizAttempts].filter((attempt) => attempt.deckId === deck.id).length
  return { due, studied, attempts }
}

export function Dashboard() {
  const app = useApp()
  const [params] = useSearchParams()
  const checkout = params.get('checkout')
  const today = todayISO()
  const due = countDue(app.decks, today)
  const streak = visibleStreak(app.progress, today)
  const longest = Math.max(app.progress.longestStreak ?? 0, app.progress.streak, streak)
  const usage = freeDeckUsage(app.decks)
  const studiedToday = app.progress.lastStudyDate === today
  const showPricing = app.ready && app.plan !== 'pro'

  return (
    <div data-testid="dashboard" className="space-y-8">
      {checkout === 'success' ? <p className="banner banner-ok">{t(app.locale, 'billingSuccess')}</p> : null}
      {checkout === 'cancel' ? <p className="banner banner-warn">{t(app.locale, 'billingCancel')}</p> : null}

      <section className="notebook rounded-[2rem] px-5 py-6 sm:px-8 sm:py-8">
        <p className="pl-8 text-xs font-semibold uppercase tracking-[0.18em] text-ember">{t(app.locale, 'dailyQueue')}</p>
        <div className="mt-3 flex flex-wrap items-end gap-x-4 gap-y-2 pl-8">
          <p className="display-xl text-ember">{due}</p>
          <h2 className="display max-w-sm">
            {due === 1 ? t(app.locale, 'dueOne') : t(app.locale, due === 0 ? 'clearTitle' : 'dueMany', { count: due })}
          </h2>
        </div>
        <p className="mt-3 pl-8 text-sm text-muted">{t(app.locale, 'remainingToday', { count: due })}</p>
        <div className="mt-6 flex flex-wrap gap-3 pl-8">
          {due > 0 ? (
            <Link to="/review" className={primaryBtn}>
              {t(app.locale, 'startReview')}
            </Link>
          ) : (
            <Link to="/create" className={primaryBtn}>
              {t(app.locale, 'newDeck')}
            </Link>
          )}
        </div>
      </section>

      <section className="grid grid-cols-3 gap-3" aria-label={t(app.locale, 'statStreak')}>
        {[
          [t(app.locale, 'statStreak'), String(streak)],
          [t(app.locale, 'longestStreak'), String(longest)],
          [t(app.locale, studiedToday ? 'todayGoalDone' : 'todayGoalOpen'), studiedToday ? '✓' : '—'],
        ].map(([label, value]) => (
          <article key={label} className="rounded-3xl border border-line bg-card px-3 py-4 sm:px-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</p>
            <p className="mt-2 font-display text-3xl sm:text-4xl">{value}</p>
          </article>
        ))}
      </section>

      <section>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-3xl">{t(app.locale, 'yourDecks')}</h2>
            <p className="mt-1 text-sm font-semibold">
              {app.plan === 'pro' ? t(app.locale, 'proUsage') : t(app.locale, 'freeUsage', usage)}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/test" className={secondaryBtn}>{t(app.locale, 'navTest')}</Link>
            <Link to="/create" className={inkBtn}>{t(app.locale, 'newDeck')}</Link>
          </div>
        </div>
        {app.decks.length === 0 ? (
          <div className="mt-4 rounded-3xl border border-dashed border-line bg-card/70 px-5 py-8">
            <h3 className="font-display text-2xl">{t(app.locale, 'emptyTitle')}</h3>
            <p className="mt-2 max-w-md text-sm text-muted">{t(app.locale, 'emptyBody')}</p>
            <button type="button" className={cx(secondaryBtn, 'mt-4')} onClick={() => void app.resetDemo()}>
              {t(app.locale, 'restore')}
            </button>
          </div>
        ) : (
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {app.decks.map((deck) => (
              <DeckCard key={deck.id} deck={deck} today={today} />
            ))}
          </div>
        )}
      </section>

      {showPricing ? (
        <section id="pricing" className="scroll-mt-24">
          <h2 className="font-display text-3xl">{t(app.locale, 'pricingTitle')}</h2>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">{t(app.locale, 'pricingBody')}</p>
          <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <article className="rounded-[1.75rem] border border-line bg-card p-5">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">{t(app.locale, 'included')}</p>
              <p className="mt-2 font-display text-4xl">
                {t(app.locale, 'priceFree')}
                <span className="font-sans text-base text-muted">{t(app.locale, 'perMonth')}</span>
              </p>
              <ul className="mt-4 space-y-2 text-sm">
                {freeFeatures.map((key) => (
                  <li key={key} className="flex gap-2">
                    <CheckIcon />
                    {t(app.locale, key)}
                  </li>
                ))}
              </ul>
              <p className="mt-5 text-sm font-semibold">{app.plan === 'free' ? t(app.locale, 'currentPlan') : t(app.locale, 'free')}</p>
            </article>
            {priceCards(app.locale).map((plan) => (
              <article
                key={plan.id}
                data-testid={`price-${plan.id}`}
                className={cx(
                  'flex flex-col rounded-[1.75rem] border p-5',
                  plan.highlight ? 'border-ember/30 bg-ink text-card' : 'border-line bg-card',
                )}
              >
                <p className={cx('text-xs font-semibold uppercase tracking-[0.16em]', plan.highlight ? 'text-gold' : 'text-muted')}>
                  {plan.badge ?? plan.name}
                </p>
                <p className="mt-2 font-display text-4xl">
                  {plan.amount}
                  <span className={cx('ml-1 font-sans text-base', plan.highlight ? 'text-card/70' : 'text-muted')}>{plan.cadence}</span>
                </p>
                <p className={cx('mt-3 flex-1 text-sm leading-relaxed', plan.highlight ? 'text-card/80' : 'text-muted')}>{plan.detail}</p>
                <button type="button" className={cx(plan.highlight ? primaryBtn : secondaryBtn, 'mt-5 w-full')} onClick={() => app.openUpgrade(plan.id)}>
                  {t(app.locale, 'upgradeCta')}
                </button>
              </article>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  )
}

function DeckCard({ deck, today }: { deck: Deck; today: string }) {
  const app = useApp()
  const [menu, setMenu] = useState(false)
  const [renaming, setRenaming] = useState(false)
  const [title, setTitle] = useState(deck.title)
  const [confirming, setConfirming] = useState(false)
  const progress = deckProgress(deck, app.progress, today)

  const exportDeck = () => {
    const blob = new Blob([JSON.stringify(deck, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${deck.title.replace(/\s+/g, '-').toLowerCase()}.json`
    link.click()
    URL.revokeObjectURL(url)
    setMenu(false)
  }

  return (
    <article className="flex flex-col rounded-3xl border border-line bg-card p-5 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="font-display text-3xl leading-tight">
            <Link to={`/deck/${deck.id}`} className="hover:text-ember">{deck.title}</Link>
          </h3>
          {deck.source === 'test' ? <Pill className="mt-2 bg-gold-soft text-ink">{t(app.locale, 'testDeckLabel')}</Pill> : null}
        </div>
        <div className="relative">
          <button type="button" className="btn btn-secondary btn-compact" aria-expanded={menu} onClick={() => setMenu((value) => !value)}>
            {t(app.locale, 'moreActions')}
          </button>
          {menu ? (
            <div className="absolute right-0 z-10 mt-2 w-44 rounded-2xl border border-line bg-card p-2 shadow-lg">
              <button type="button" className="block w-full rounded-xl px-3 py-2 text-left text-sm font-semibold hover:bg-paper" onClick={() => { setRenaming(true); setMenu(false) }}>
                {t(app.locale, 'renameDeck')}
              </button>
              <button type="button" className="block w-full rounded-xl px-3 py-2 text-left text-sm font-semibold hover:bg-paper" onClick={exportDeck}>
                {t(app.locale, 'exportDeck')}
              </button>
              <button type="button" className="block w-full rounded-xl px-3 py-2 text-left text-sm font-semibold text-ember hover:bg-paper" onClick={() => { setConfirming(true); setMenu(false) }}>
                {t(app.locale, 'deleteDeck')}
              </button>
            </div>
          ) : null}
        </div>
      </div>
      <p className="mt-3 text-sm font-medium">{t(app.locale, 'cardsCount', { count: deck.cards.length })}</p>
      <p className="mt-1 text-sm text-muted">{t(app.locale, 'deckProgress', { due: progress.due, cards: deck.cards.length })}</p>
      <Link to={deck.source === 'test' ? `/deck/${deck.id}/exam` : `/deck/${deck.id}/study`} className={cx(primaryBtn, 'mt-4')}>
        {t(app.locale, 'studyNow')}
      </Link>
      {renaming ? (
        <form
          className="mt-3 flex gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            void app.renameDeck(deck.id, title).then(() => setRenaming(false))
          }}
        >
          <input className="min-w-0 flex-1 rounded-2xl border border-line px-3 py-2" value={title} onChange={(event) => setTitle(event.target.value)} />
          <button type="submit" className={secondaryBtn}>{t(app.locale, 'saveRename')}</button>
        </form>
      ) : null}
      {confirming ? (
        <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
          <span>{t(app.locale, 'confirmDelete')}</span>
          <button type="button" className="font-semibold text-ember" onClick={() => void app.deleteDeck(deck.id)}>{t(app.locale, 'confirm')}</button>
          <button type="button" className="font-semibold" onClick={() => setConfirming(false)}>{t(app.locale, 'cancel')}</button>
        </div>
      ) : null}
      <span className="sr-only">{t(app.locale, sourceKey(deck.source))}</span>
    </article>
  )
}
