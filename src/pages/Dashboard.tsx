import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CheckIcon, Pill, inkBtn, primaryBtn, secondaryBtn, sourceKey } from '../components/ui'
import { t, type MessageKey } from '../i18n'
import { freeDeckUsage } from '../lib/limits'
import { isNativeApp } from '../lib/native'
import { priceCards } from '../lib/pricing'
import { cx } from '../lib/cx'
import { useApp } from '../state/AppState'
import { fetchMe } from '../lib/accountApi'
import { greetingKey, todayISO, visibleStreak } from '../lib/dates'
import { calculateReadiness } from '../lib/readiness'
import { ensurePack } from '../lib/studyPack'
import { uid } from '../lib/ids'
import { toMissed } from '../lib/missed'
import type { Deck } from '../types'

const freeFeatures = ['freeFeature1', 'freeFeature2', 'freeFeature3', 'freeFeature4', 'freeFeature5'] as const
const proFeatures = ['proFeature1', 'proFeature2', 'proFeature3', 'proFeature4', 'proFeature5'] as const
const landingFeatures: Array<{ title: MessageKey; body: MessageKey }> = [
  { title: 'featureExamTitle', body: 'featureExamBody' },
  { title: 'featureGuideTitle', body: 'featureGuideBody' },
  { title: 'featureDrillTitle', body: 'featureDrillBody' },
  { title: 'featureCardsTitle', body: 'featureCardsBody' },
  { title: 'featureProAiTitle', body: 'featureProAiBody' },
]


function deckProgress(deck: Deck, progress: { examAttempts?: { deckId: string | null }[]; quizAttempts: { deckId: string | null }[]; masteredIds?: string[] }, today: string) {
  const due = deck.cards.filter((card) => card.due <= today).length
  const studied = (progress.masteredIds ?? []).filter((id) => id.startsWith(`${deck.id}:`)).length
  const attempts = [...(progress.examAttempts ?? []), ...progress.quizAttempts].filter((attempt) => attempt.deckId === deck.id).length
  return { due, studied, attempts }
}

function ArcMetric({
  label,
  value,
  detail,
  tone = 'primary',
}: {
  label: string
  value: number
  detail: string
  tone?: 'primary' | 'pine' | 'ember'
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(value)))
  const ticks = Array.from({ length: 11 }, (_, index) => {
    const angle = (180 + (180 * index) / 10) * (Math.PI / 180)
    return {
      x1: 80 + 57 * Math.cos(angle),
      y1: 78 + 57 * Math.sin(angle),
      x2: 80 + 65 * Math.cos(angle),
      y2: 78 + 65 * Math.sin(angle),
    }
  })

  return (
    <article className={`arc-metric arc-metric-${tone}`}>
      <p className="arc-metric-label">{label}</p>
      <div className="arc-metric-gauge" aria-label={`${label}: ${clamped}%`}>
        <svg viewBox="0 0 160 96" role="img" aria-hidden="true">
          <path className="arc-metric-track" d="M15 78 A65 65 0 0 1 145 78" pathLength="100" />
          <path className="arc-metric-progress" d="M15 78 A65 65 0 0 1 145 78" pathLength="100" strokeDasharray={`${clamped} 100`} />
          {ticks.map((tick, index) => (
            <line key={index} className="arc-metric-tick" x1={tick.x1} y1={tick.y1} x2={tick.x2} y2={tick.y2} />
          ))}
        </svg>
        <div className="arc-metric-value">
          <strong>{clamped}%</strong>
        </div>
      </div>
      <p className="arc-metric-detail">{detail}</p>
    </article>
  )
}

const MODE_ICONS = {
  cards: 'M8 6h11v13H8zM5 9v11h11',
  exam: 'M7 3.5h10v17H7zM9.5 8h5M9.5 12h5M9.5 16h3',
  guide: 'M6 4h8.5L18 7.5V20H6zM9 11h6M9 15h6',
  drills: 'M12 3.5 14.2 8l4.8.6-3.5 3.3.9 4.8L12 14.6 7.6 16.7l.9-4.8L5 8.6 9.8 8z',
  readiness: 'M4 19V5M4 19h16M8 15l3-4 3 2 4-6',
  create: 'M12 5v14M5 12h14',
} as const

function ModeIcon({ name }: { name: keyof typeof MODE_ICONS }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={MODE_ICONS[name]} />
    </svg>
  )
}

export function Dashboard() {
  const app = useApp()
  const [params, setParams] = useSearchParams()
  const [confirmReset, setConfirmReset] = useState(false)
  const [localHour, setLocalHour] = useState(() => new Date().getHours())
  const checkout = params.get('checkout')
  useEffect(() => {
    const updateHour = () => setLocalHour(new Date().getHours())
    const interval = window.setInterval(updateHour, 60_000)
    return () => window.clearInterval(interval)
  }, [])
  useEffect(() => {
    if (checkout !== 'success') return
    if (app.plan === 'pro') {
      setParams((current) => {
        const next = new URLSearchParams(current)
        next.delete('checkout')
        return next
      }, { replace: true })
      return
    }
    let attempts = 0
    const interval = window.setInterval(() => {
      attempts += 1
      void fetchMe().then((account) => {
        if (account?.plan === 'pro' && ['active', 'trialing', 'past_due'].includes(account.planStatus)) {
          window.clearInterval(interval)
          app.reload()
          setParams((current) => {
            const next = new URLSearchParams(current)
            next.delete('checkout')
            return next
          }, { replace: true })
        } else if (attempts >= 10) {
          window.clearInterval(interval)
        }
      })
    }, 1_500)
    return () => window.clearInterval(interval)
  }, [checkout, app.plan])
  const today = todayISO()
  const streak = visibleStreak(app.progress, today)
  const usage = freeDeckUsage(app.decks)
  const greetingName = app.session.email
    ? app.session.email.split('@')[0].replace(/[._-]+/g, ' ')
    : t(app.locale, 'guest')
  const greeting = t(app.locale, greetingKey(localHour))
  const questionOptions = app.decks.flatMap((deck) =>
    ensurePack(deck).examQuestions.map((question) => ({ deck, question })),
  )
  const daySeed = Number(today.replaceAll('-', '')) || 1
  const questionOfDay = questionOptions.length > 0
    ? questionOptions[daySeed % questionOptions.length]
    : null
  const qodKey = `lumen-academy:qod:${today}`
  const [qodPicked, setQodPicked] = useState<string | null>(() => {
    if (!questionOfDay) return null
    try {
      const stored = JSON.parse(localStorage.getItem(qodKey) ?? 'null') as { questionId?: string; choiceId?: string } | null
      return stored?.questionId === questionOfDay.question.id ? stored.choiceId ?? null : null
    } catch {
      return null
    }
  })
  const answerQod = (choiceId: string) => {
    if (!questionOfDay || qodPicked) return
    const correct = choiceId === questionOfDay.question.correctChoiceId
    setQodPicked(choiceId)
    try {
      localStorage.setItem(qodKey, JSON.stringify({ questionId: questionOfDay.question.id, choiceId }))
    } catch {
      // The in-memory answer still completes the daily question for this session.
    }
    app.recordOutcome({
      quiz: {
        id: uid('qod'),
        deckId: questionOfDay.deck.id,
        correct: correct ? 1 : 0,
        total: 1,
        durationMs: 0,
        createdAt: new Date().toISOString(),
      },
      addMissed: correct ? [] : [toMissed(questionOfDay.deck.id, questionOfDay.question, new Date().toISOString())],
      clearMissed: correct ? [{ deckId: questionOfDay.deck.id, questionId: questionOfDay.question.id }] : [],
    })
  }
  const readinessRows = app.decks.map((deck) => {
    const pack = ensurePack(deck)
    return calculateReadiness({
      examAttempts: (app.progress.examAttempts ?? []).filter((attempt) => attempt.deckId === deck.id),
      quizAttempts: app.progress.quizAttempts.filter((attempt) => attempt.deckId === deck.id),
      bankTopics: [...new Set(pack.examQuestions.map((question) => question.topic))],
      missedOpen: (app.progress.missed ?? []).filter((item) => item.deckId === deck.id).length,
      missedCleared: (app.progress.masteredIds ?? []).filter((id) => id.startsWith(`${deck.id}:`)).length,
    }).score
  })
  const overallReadiness = readinessRows.length === 0
    ? 0
    : Math.round(readinessRows.reduce((sum, score) => sum + score, 0) / readinessRows.length)
  const dueCards = app.decks.reduce((sum, deck) => sum + deck.cards.filter((card) => card.due <= today).length, 0)
  const streakProgress = Math.min(100, Math.round((streak / 7) * 100))
  return (
    <div data-testid="dashboard" className="space-y-4 sm:space-y-6">
      {checkout === 'success' ? <p className="banner banner-ok">{t(app.locale, 'billingSuccess')}</p> : null}
      {checkout === 'cancel' ? <p className="banner banner-warn">{t(app.locale, 'billingCancel')}</p> : null}

      <div className="dashboard-layout min-w-0 space-y-4">
        <section className="dashboard-hero">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">{greeting}</p>
          <h1 className="display mt-1 text-3xl sm:text-4xl">{greetingName}</h1>
        </section>

        <section className="dashboard-metrics" aria-label={t(app.locale, 'readinessTitle')}>
          <ArcMetric
            label={t(app.locale, 'readinessOverall')}
            value={overallReadiness}
            detail={overallReadiness >= 80 ? t(app.locale, 'readinessStrong') : t(app.locale, 'readinessWeak')}
            tone="primary"
          />
          <ArcMetric
            label={t(app.locale, 'statStreak')}
            value={streakProgress}
            detail={t(app.locale, 'dayStreak', { count: streak })}
            tone="ember"
          />
          <ArcMetric
            label={t(app.locale, 'dueToday')}
            value={dueCards === 0 ? 100 : Math.max(0, 100 - Math.min(100, dueCards * 10))}
            detail={t(app.locale, 'cardsCount', { count: dueCards })}
            tone="pine"
          />
        </section>

        <section>
          <article className="rounded-3xl border border-line bg-card p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">{t(app.locale, 'questionOfDay')}</p>
            {questionOfDay ? (
              <div className="mt-3">
                <p className="text-sm font-semibold leading-relaxed">{questionOfDay.question.prompt}</p>
                <div className="mt-3 grid gap-2">
                  {questionOfDay.question.choices.map((choice) => {
                    const revealed = qodPicked !== null
                    const isCorrect = choice.id === questionOfDay.question.correctChoiceId
                    return (
                      <button
                        key={choice.id}
                        type="button"
                        disabled={revealed}
                        onClick={() => answerQod(choice.id)}
                        className={cx(
                          'rounded-xl border border-line px-3 py-2 text-left text-sm',
                          revealed && isCorrect && 'border-pine bg-pine-soft',
                          revealed && choice.id === qodPicked && !isCorrect && 'border-ember bg-rose',
                        )}
                      >
                        {choice.text}
                      </button>
                    )
                  })}
                </div>
                {qodPicked ? (
                  <p className={cx('mt-3 text-sm font-semibold', qodPicked === questionOfDay.question.correctChoiceId ? 'text-pine' : 'text-ember')}>
                    {qodPicked === questionOfDay.question.correctChoiceId ? t(app.locale, 'qodCorrect') : t(app.locale, 'qodWrong')}
                  </p>
                ) : null}
              </div>
            ) : (
              <p className="mt-3 text-sm text-muted">{t(app.locale, 'qodEmpty')}</p>
            )}
          </article>
        </section>

        <section>
            <div className="mb-2 flex items-end justify-between gap-3">
              <div>
                <h2 className="font-display text-xl sm:text-2xl">{t(app.locale, 'studyModes')}</h2>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <Link to="/review" className="dashboard-mode"><ModeIcon name="cards" /><strong>{t(app.locale, 'navFlashcards')}</strong></Link>
              <Link to="/exam" className="dashboard-mode"><ModeIcon name="exam" /><strong>{t(app.locale, 'navExam')}</strong></Link>
              <Link to="/guide" className="dashboard-mode"><ModeIcon name="guide" /><strong>{t(app.locale, 'navGuide')}</strong></Link>
              <Link to="/drills" className="dashboard-mode"><ModeIcon name="drills" /><strong>{t(app.locale, 'navDrills')}</strong></Link>
              <Link to="/readiness" className="dashboard-mode"><ModeIcon name="readiness" /><strong>{t(app.locale, 'navReadiness')}</strong></Link>
              <Link to="/create" className="dashboard-mode"><ModeIcon name="create" /><strong>{t(app.locale, 'buildOwn')}</strong></Link>
            </div>
          </section>

        <section>
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <h2 className="font-display text-xl sm:text-2xl">{t(app.locale, 'yourDecks')}</h2>
                <p className="mt-1 text-xs font-semibold text-muted">
                  {app.plan === 'pro' ? t(app.locale, 'proUsage') : t(app.locale, 'freeUsage', usage)}
                </p>
              </div>
              <Link to="/create" className={inkBtn}>{t(app.locale, 'newDeck')}</Link>
            </div>
            {app.decks.length === 0 ? (
              <div className="mt-3 rounded-2xl border border-dashed border-line bg-card/70 px-4 py-5">
                <h3 className="font-display text-xl">{t(app.locale, 'emptyTitle')}</h3>
                <p className="mt-1 max-w-md text-sm text-muted">{t(app.locale, 'emptyBody')}</p>
                <button type="button" className={cx(secondaryBtn, 'mt-3')} onClick={() => void app.resetDemo()}>
                  {t(app.locale, 'restore')}
                </button>
              </div>
            ) : (
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {app.decks.slice(0, 4).map((deck) => (
                  <DeckCard key={deck.id} deck={deck} today={today} />
                ))}
              </div>
            )}
            {confirmReset ? (
              <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
                <span>{t(app.locale, 'resetProgressBody')}</span>
                <button type="button" className="font-semibold text-ember" onClick={() => void app.resetProgress().then(() => setConfirmReset(false))}>
                  {t(app.locale, 'resetProgressConfirm')}
                </button>
                <button type="button" className="font-semibold" onClick={() => setConfirmReset(false)}>
                  {t(app.locale, 'cancel')}
                </button>
              </div>
            ) : (
              <button type="button" className="mt-4 font-semibold text-ink underline decoration-line underline-offset-4" onClick={() => setConfirmReset(true)}>
                {t(app.locale, 'resetProgress')}
              </button>
            )}
        </section>

        <section>
          <h2 className="font-display text-xl sm:text-2xl">{t(app.locale, 'featuresTitle')}</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {landingFeatures.map((feature) => (
              <article key={feature.title} className="rounded-3xl border border-line bg-card p-4">
                <h3 className="font-semibold">{t(app.locale, feature.title)}</h3>
                <p className="mt-1 text-sm leading-relaxed text-muted">{t(app.locale, feature.body)}</p>
              </article>
            ))}
          </div>
        </section>

        <section id="pricing" className="scroll-mt-24">
          <h2 className="font-display text-xl sm:text-2xl">{t(app.locale, 'pricingTitle')}</h2>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">{t(app.locale, 'pricingBody')}</p>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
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
            <article className="rounded-[1.75rem] border border-ember/30 bg-card p-5">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-ember">{t(app.locale, 'pro')}</p>
              <p className="mt-2 font-display text-4xl">
                {t(app.locale, 'pricePro')}
                <span className="font-sans text-base text-muted">{t(app.locale, 'perMonth')}</span>
              </p>
              <ul className="mt-4 space-y-2 text-sm">
                {proFeatures.map((key) => (
                  <li key={key} className="flex gap-2">
                    <CheckIcon />
                    {t(app.locale, key)}
                  </li>
                ))}
              </ul>
              {app.plan === 'pro' ? (
                <p className="mt-5 text-sm font-semibold">{t(app.locale, 'currentPlan')}</p>
              ) : isNativeApp() ? (
                <p className="mt-5 text-sm text-muted">{t(app.locale, 'nativeBillingHint')}</p>
              ) : (
                <button type="button" className={cx(primaryBtn, 'mt-5 w-full')} onClick={() => app.openUpgrade()}>
                  {t(app.locale, 'upgradeCta')}
                </button>
              )}
            </article>
          </div>
          {app.plan !== 'pro' && !isNativeApp() ? (
            <div className="mt-4 grid gap-4 md:grid-cols-3">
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
          ) : null}
        </section>
      </div>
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
    <article className="deck-card flex flex-col rounded-3xl border border-line bg-card p-4 shadow-sm sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="mt-2 font-display text-3xl leading-tight">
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
