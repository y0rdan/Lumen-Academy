import { useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { CertBadge, Pill, inkBtn, sourceKey } from '../components/ui'
import { ensurePack } from '../lib/studyPack'
import { calculateReadiness, readinessKey } from '../lib/readiness'
import { t } from '../i18n'
import { isDue, todayISO } from '../lib/dates'
import { latestQuiz } from '../lib/stats'
import { isAllowedYoutubeUrl } from '../lib/youtube'
import { useApp } from '../state/AppState'

export function DeckDetail() {
  const { deckId } = useParams()
  const app = useApp()
  const navigate = useNavigate()
  const location = useLocation()
  const [confirming, setConfirming] = useState(false)
  const deck = app.decks.find((item) => item.id === deckId)
  const saved = Boolean((location.state as { saved?: boolean } | null)?.saved)
  const today = todayISO()

  if (!deck) {
    return (
      <div className="mx-auto max-w-lg py-10">
        <h1 className="font-display text-4xl">{t(app.locale, 'deckMissing')}</h1>
        <Link to="/" className="mt-4 inline-block font-semibold text-ember">
          {t(app.locale, 'backHome')}
        </Link>
      </div>
    )
  }

  const due = deck.cards.filter((card) => isDue(card.due, today)).length
  const quiz = latestQuiz(app.progress, deck.id)
  const pack = ensurePack(deck)
  const readiness = calculateReadiness({
    examAttempts: (app.progress.examAttempts ?? []).filter((attempt) => attempt.deckId === deck.id),
    quizAttempts: app.progress.quizAttempts.filter((attempt) => attempt.deckId === deck.id),
    bankTopics: [...new Set(pack.examQuestions.map((question) => question.topic))],
    missedOpen: (app.progress.missed ?? []).filter((item) => item.deckId === deck.id).length,
    missedCleared: (app.progress.masteredIds ?? []).filter((id) => id.startsWith(`${deck.id}:`)).length,
  })

  return (
    <div className="space-y-6">
      <Link to="/" className="text-sm font-semibold text-muted">
        ← {t(app.locale, 'backLink')}
      </Link>
      {saved ? <p className="rounded-2xl bg-pine-soft px-4 py-3 text-sm">{t(app.locale, 'savedBanner')}</p> : null}
      {deck.demo ? <p className="rounded-2xl bg-gold-soft px-4 py-3 text-sm">{t(app.locale, 'demoNote')}</p> : null}
      <div className="flex flex-wrap items-center gap-2">
        <Pill className="bg-card">{deck.language === 'es' ? 'ES' : 'EN'}</Pill>
        <CertBadge code={deck.cert} />
        <Pill className="bg-paper-deep">{t(app.locale, sourceKey(deck.source))}</Pill>
        {quiz ? <Pill className="bg-pine-soft text-pine">{t(app.locale, 'lastQuiz', { percent: Math.round((quiz.correct / quiz.total) * 100) })}</Pill> : null}
      </div>
      <h1 className="display">{deck.title}</h1>
      <p className="max-w-2xl text-base leading-relaxed text-muted">{deck.description}</p>
      {isAllowedYoutubeUrl(deck.sourceLabel) ? (
        <a className="inline-block text-sm font-semibold text-ember" href={deck.sourceLabel} target="_blank" rel="noreferrer">
          {deck.sourceLabel}
        </a>
      ) : null}
      {deck.language !== app.locale ? (
        <button type="button" className="text-sm font-semibold underline underline-offset-4" onClick={() => app.setLanguage(deck.language)}>
          {deck.language === 'es' ? t(app.locale, 'switchToEs') : t(app.locale, 'switchToEn')}
        </button>
      ) : null}
      <p className="text-sm font-medium">
        {t(app.locale, 'cardsCount', { count: deck.cards.length })}
        {' · '}
        {due === 0 ? t(app.locale, 'noneDue') : t(app.locale, 'dueCount', { count: due })}
      </p>
      <p className="font-mono text-sm font-semibold">
        {readiness.score}% · {t(app.locale, readinessKey(readiness.status))}
        {' · '}
        {t(app.locale, 'questionsCount', { count: pack.examQuestions.length })}
      </p>
      <div className="space-y-3">
        <Link to={`/deck/${deck.id}/exam`} className={inkBtn}>
          {t(app.locale, 'startPractice')}
        </Link>
        <p className="flex flex-wrap gap-x-4 gap-y-2 text-sm font-semibold">
          <Link className="underline decoration-line underline-offset-4" to={`/deck/${deck.id}/guide`}>{t(app.locale, 'openGuide')}</Link>
          <Link className="underline decoration-line underline-offset-4" to="/drills">{t(app.locale, 'openDrills')}</Link>
          <Link className="underline decoration-line underline-offset-4" to={`/deck/${deck.id}/study`}>{t(app.locale, 'openCards')}</Link>
        </p>
      </div>
      <section>
        <h2 className="font-display text-2xl">{t(app.locale, 'cardsHeading')}</h2>
        <ol className="mt-3 divide-y divide-line overflow-hidden rounded-3xl border border-line bg-card">
          {deck.cards.map((card, index) => (
            <li key={card.id} className="grid gap-2 px-4 py-4 sm:grid-cols-[auto_1fr_auto] sm:items-start">
              <span className="font-display text-lg text-muted">{String(index + 1).padStart(2, '0')}</span>
              <div>
                <p className="font-medium">{card.front}</p>
                <p className="mt-1 text-sm text-muted">{card.back}</p>
              </div>
              <span className="text-xs font-semibold uppercase tracking-wide text-muted">
                {isDue(card.due, today) ? t(app.locale, 'dueToday') : t(app.locale, 'notDue')}
              </span>
            </li>
          ))}
        </ol>
      </section>
      {confirming ? (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span>{t(app.locale, 'confirmDelete')}</span>
          <button
            type="button"
            className="font-semibold text-ember"
            onClick={() => {
              void app.deleteDeck(deck.id).then(() => navigate('/'))
            }}
          >
            {t(app.locale, 'confirm')}
          </button>
          <button type="button" className="font-semibold" onClick={() => setConfirming(false)}>
            {t(app.locale, 'cancel')}
          </button>
        </div>
      ) : (
        <button type="button" className="text-sm font-semibold text-ember" onClick={() => setConfirming(true)}>
          {t(app.locale, 'deleteDeck')}
        </button>
      )}
    </div>
  )
}
