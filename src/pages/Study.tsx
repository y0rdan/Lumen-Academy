import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { t, type MessageKey } from '../i18n'
import { cx } from '../lib/cx'
import { isDue, todayISO } from '../lib/dates'
import { DAILY_CARD_LIMIT } from '../lib/stats'
import { useRevealActionScroll, useScrollQuestionToStart } from '../lib/useActionScroll'
import { useApp } from '../state/AppState'
import type { Card, Grade } from '../types'

interface StudyItem {
  deckId: string
  deckTitle: string
  card: Card
  againInSession: number
}

const grades: Array<{ grade: Grade; key: MessageKey; className: string; shortcut: string }> = [
  { grade: 'again', key: 'rateAgain', className: 'bg-rose text-ember-deep', shortcut: '1' },
  { grade: 'hard', key: 'rateHard', className: 'bg-gold-soft text-ink', shortcut: '2' },
  { grade: 'good', key: 'rateGood', className: 'bg-pine text-on-pine', shortcut: '3' },
  { grade: 'easy', key: 'rateEasy', className: 'bg-ink text-card', shortcut: '4' },
]

export function StudySession({ mode }: { mode: 'deck' | 'review' }) {
  const { deckId } = useParams()
  const [params] = useSearchParams()
  const app = useApp()
  const [queue, setQueue] = useState<StudyItem[] | null>(null)
  const [index, setIndex] = useState(0)
  const [flipped, setFlipped] = useState(false)
  const [done, setDone] = useState(false)
  const [missing, setMissing] = useState(false)
  const [empty, setEmpty] = useState(false)
  const [forceAll, setForceAll] = useState(false)
  const [last, setLast] = useState<{ grade: Grade; interval: number } | null>(null)
  const [counts, setCounts] = useState({ again: 0, hard: 0, good: 0, easy: 0 })
  const started = useRef(false)
  const cardRef = useRef<HTMLDivElement>(null)
  const ratesRef = useRef<HTMLDivElement>(null)
  const filter = params.get('cards')

  useRevealActionScroll(flipped, ratesRef)
  useScrollQuestionToStart(`${index}:${flipped ? 'back' : 'front'}`, cardRef, Boolean(queue?.length) && !done && !missing && !empty && !flipped)

  useEffect(() => {
    if (started.current) return
    started.current = true
    const today = todayISO()
    const only = new Set((filter ?? '').split(',').filter(Boolean))
    if (mode === 'deck') {
      const deck = app.decks.find((item) => item.id === deckId)
      if (!deck) {
        setMissing(true)
        setQueue([])
        return
      }
      const chosen = deck.cards.filter((card) => (only.size > 0 ? only.has(card.id) : forceAll || isDue(card.due, today)))
      if (chosen.length === 0) {
        setEmpty(true)
        setQueue([])
        return
      }
      setQueue(chosen.map((card) => ({ deckId: deck.id, deckTitle: deck.title, card, againInSession: 0 })))
      return
    }
    const due = app.decks.flatMap((deck) =>
      deck.cards
        .filter((card) => isDue(card.due, today))
        .map((card) => ({ deckId: deck.id, deckTitle: deck.title, card, againInSession: 0 })),
    ).slice(0, DAILY_CARD_LIMIT)
    if (due.length === 0) {
      setEmpty(true)
      setQueue([])
      return
    }
    setQueue(due)
  }, [app.decks, deckId, filter, forceAll, mode])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target
      if (target instanceof HTMLElement) {
        const tag = target.tagName
        if (tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable) return
      }
      if (done || missing || empty) return
      if (event.key === ' ' || event.key === 'Spacebar') {
        if (target instanceof HTMLButtonElement) return
        event.preventDefault()
        setFlipped((value) => !value)
      }
      if (!flipped) return
      const found = grades.find((item) => item.shortcut === event.key)
      if (found) {
        event.preventDefault()
        rate(found.grade)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const rate = (grade: Grade) => {
    if (!queue || done) return
    const item = queue[index]
    if (!item) return
    const result = app.grade(item.deckId, item.card.id, grade)
    setLast({ grade, interval: result.interval })
    setCounts((current) => ({ ...current, [grade]: current[grade] + 1 }))
    setFlipped(false)
    const updated = { ...item, card: { ...item.card, due: result.due, interval: result.interval }, againInSession: item.againInSession + (grade === 'again' ? 1 : 0) }
    let nextQueue = queue.map((entry, entryIndex) => (entryIndex === index ? updated : entry))
    if (grade === 'again' && updated.againInSession <= 2) nextQueue = [...nextQueue, { ...updated }]
    if (index + 1 >= nextQueue.length) {
      setQueue(nextQueue)
      setDone(true)
      return
    }
    setQueue(nextQueue)
    setIndex(index + 1)
  }

  if (missing) {
    return (
      <Shell>
        <h1 className="display">{t(app.locale, 'deckMissing')}</h1>
        <Link to="/" className="btn btn-ghost mt-4">{t(app.locale, 'backHome')}</Link>
      </Shell>
    )
  }

  if (empty) {
    return (
      <Shell>
        <h1 className="display">
          {mode === 'review' ? t(app.locale, 'reviewEmptyTitle') : t(app.locale, 'studyEmptyTitle')}
        </h1>
        <p className="mt-3 text-muted">
          {mode === 'review' ? t(app.locale, 'reviewEmptyBody') : t(app.locale, 'studyEmptyBody')}
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          {mode === 'deck' && !filter ? (
            <button
              type="button"
              className="btn btn-ink"
              onClick={() => {
                started.current = false
                setEmpty(false)
                setForceAll(true)
              }}
            >
              {t(app.locale, 'studyAll')}
            </button>
          ) : null}
          <Link to="/" className="btn btn-secondary">
            {t(app.locale, 'backHome')}
          </Link>
        </div>
      </Shell>
    )
  }

  if (!queue || queue.length === 0) {
    return (
      <Shell>
        <div className="empty-state">
          <div className="loading-shimmer mb-3 h-2 w-36 rounded-full" aria-hidden="true" />
          <p className="text-muted">{t(app.locale, 'loading')}</p>
        </div>
      </Shell>
    )
  }

  if (done) {
    return (
      <Shell>
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-pine">{t(app.locale, 'sessionDone')}</p>
        <h1 className="display mt-3">{t(app.locale, 'sessionDone')}</h1>
        <p className="mt-3 max-w-md text-muted">{t(app.locale, 'sessionBody')}</p>
        <ul className="motion-stagger mt-6 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <li className="rounded-2xl bg-rose px-3 py-3">{t(app.locale, 'againCount', { count: counts.again })}</li>
          <li className="rounded-2xl bg-gold-soft px-3 py-3">{t(app.locale, 'hardCount', { count: counts.hard })}</li>
          <li className="rounded-2xl bg-pine-soft px-3 py-3">{t(app.locale, 'goodCount', { count: counts.good })}</li>
          <li className="rounded-2xl bg-card px-3 py-3">{t(app.locale, 'easyCount', { count: counts.easy })}</li>
        </ul>
        <Link to="/" className="btn btn-primary mt-6">
          {t(app.locale, 'backHome')}
        </Link>
      </Shell>
    )
  }

  const item = queue[index]
  const progress = Math.round(((index + 1) / queue.length) * 100)
  const gradeKey: MessageKey =
    last?.grade === 'again' ? 'gradeAgain' : last?.grade === 'hard' ? 'gradeHard' : last?.grade === 'easy' ? 'gradeEasy' : 'gradeGood'

  return (
    <Shell>
      <div ref={cardRef} data-testid="flashcard" className="mx-auto flex w-full max-w-xl flex-1 flex-col">
        <div className="flex items-center justify-between gap-3 text-sm">
          <Link to={mode === 'deck' && deckId ? `/deck/${deckId}` : '/'} className="font-semibold text-muted">
            ← {t(app.locale, 'backLink')}
          </Link>
          <p className="font-semibold">{t(app.locale, 'progressLabel', { current: index + 1, total: queue.length })}</p>
        </div>
        <p className="mt-2 truncate text-sm text-muted">
          {mode === 'review' ? t(app.locale, 'fromDeck', { name: item.deckTitle }) : item.deckTitle}
        </p>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-paper-deep" role="progressbar" aria-valuenow={index + 1} aria-valuemax={queue.length} aria-valuemin={1}>
          <div className="progress-fill h-full rounded-full bg-ember" style={{ width: `${progress}%` }} />
        </div>

        <div className="flip-scene mx-auto mt-5 w-full max-w-xl" aria-live="polite">
          <button
            type="button"
            className="flashcard-flipper"
            aria-label={`${t(app.locale, flipped ? 'answer' : 'question')}: ${flipped ? item.card.back : item.card.front}`}
            aria-pressed={flipped}
            onClick={() => setFlipped((value) => !value)}
          >
            <span className={cx('flashcard-inner', flipped && 'flashcard-inner-flipped')}>
              <span aria-hidden="true" className="flashcard-face notebook rounded-[1.75rem] px-6 pb-16 pt-6 pl-14 text-left">
                <span className="text-xs font-semibold uppercase tracking-[0.16em] text-ember">{t(app.locale, 'question')}</span>
                <span className="card-face-text mt-4 block">{item.card.front}</span>
                <span className="absolute bottom-5 left-14 right-6 text-sm text-muted">{t(app.locale, 'flipHint')}</span>
              </span>
              <span aria-hidden="true" className="flashcard-face flashcard-back notebook rounded-[1.75rem] px-6 py-6 pl-14 text-left">
                <span className="text-xs font-semibold uppercase tracking-[0.16em] text-pine">{t(app.locale, 'answer')}</span>
                <span className="card-face-text mt-4 block">{item.card.back}</span>
              </span>
            </span>
          </button>
        </div>

        {flipped ? (
          <div ref={ratesRef} data-testid="flashcard-rates" className="flashcard-rates mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {grades.map((itemGrade) => (
              <button
                key={itemGrade.grade}
                type="button"
                className={cx('rate', itemGrade.className)}
                onClick={() => rate(itemGrade.grade)}
              >
                <span className="mr-1 opacity-70">{itemGrade.shortcut}</span>
                {t(app.locale, itemGrade.key)}
              </button>
            ))}
          </div>
        ) : (
          <button type="button" className="btn btn-primary btn-block mt-4" onClick={() => setFlipped(true)}>
            {t(app.locale, 'showAnswer')}
          </button>
        )}
        {flipped && item.card.explanation ? (
          <p className="answer-feedback mt-4 rounded-2xl bg-paper/80 p-3 text-sm leading-relaxed text-muted">{item.card.explanation}</p>
        ) : null}
        <p className="mt-3 text-sm text-muted" aria-live="polite">
          {last
            ? `${t(app.locale, 'lastRating')}: ${t(app.locale, gradeKey)} · ${
                last.interval <= 1 ? t(app.locale, 'nextTomorrow') : t(app.locale, 'nextInDays', { count: last.interval })
              }`
            : t(app.locale, 'shortcutHint')}
        </p>
      </div>
    </Shell>
  )
}

function Shell({ children }: { children: ReactNode }) {
  return <div className="study-shell mx-auto flex min-h-dvh max-w-3xl flex-col">{children}</div>
}
