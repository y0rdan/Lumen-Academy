import { Link } from 'react-router-dom'
import { openMissCount } from '../lib/missed'
import { t } from '../i18n'
import { calculateReadiness, readinessKey } from '../lib/readiness'
import { ensurePack } from '../lib/studyPack'
import { useApp } from '../state/AppState'
import { CountUp } from '../components/CountUp'

export function ExamReadiness() {
  const app = useApp()
  const rows = app.decks.map((deck) => {
    const pack = ensurePack(deck)
    const result = calculateReadiness({
      examAttempts: (app.progress.examAttempts ?? []).filter((attempt) => attempt.deckId === deck.id),
      quizAttempts: app.progress.quizAttempts.filter((attempt) => attempt.deckId === deck.id),
      bankTopics: [...new Set(pack.examQuestions.map((question) => question.topic))],
      missedOpen: openMissCount(app.progress.missed ?? [], deck.id, pack.examQuestions),
      missedCleared: (app.progress.masteredIds ?? []).filter((id) => id.startsWith(`${deck.id}:`)).length,
    })
    return { deck, result }
  })
  const attempted = rows.filter((row) => row.result.score > 0 || (app.progress.examAttempts ?? []).some((attempt) => attempt.deckId === row.deck.id) || app.progress.quizAttempts.some((attempt) => attempt.deckId === row.deck.id))
  const overall = attempted.length === 0 ? 0 : Math.round(attempted.reduce((sum, row) => sum + row.result.score, 0) / attempted.length)

  if (attempted.length === 0) {
    return (
      <div data-testid="readiness" className="empty-state space-y-4">
        <h1 className="display">{t(app.locale, 'readinessPageTitle')}</h1>
        <p className="max-w-xl text-sm leading-relaxed text-muted">{t(app.locale, 'readinessEmpty')}</p>
        <Link to="/review" className="btn btn-primary">{t(app.locale, 'readinessStart')}</Link>
      </div>
    )
  }

  return (
    <div data-testid="readiness" className="space-y-6">
      <h1 className="display">{t(app.locale, 'readinessPageTitle')}</h1>
      <section className="rounded-3xl border border-line bg-card p-5">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">{t(app.locale, 'readinessOverall')}</p>
        <p className="mt-2 font-display text-5xl"><CountUp value={overall} suffix="%" /></p>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-paper-deep" aria-hidden="true">
          <div className="progress-fill h-full rounded-full bg-pine" style={{ width: `${overall}%` }} />
        </div>
      </section>
      <ul className="motion-stagger space-y-3">
        {rows.map(({ deck, result }) => {
          const strong = result.weakAreas.length === 0 && result.score >= 70
          return (
            <li key={deck.id} className="rounded-3xl border border-line bg-card p-5">
              <p className="font-display text-2xl">{deck.title}</p>
              <p className="mt-1 text-sm font-semibold">{t(app.locale, 'readinessDeckScore', { score: result.score, status: t(app.locale, readinessKey(result.status)) })}</p>
              <p className="mt-3 text-sm text-muted">
                {strong || result.weakAreas.length === 0 ? t(app.locale, 'readinessStrong') : t(app.locale, 'readinessWeak')}
                {result.weakAreas.length > 0 ? `: ${result.weakAreas.map((area) => area.topic).join(', ')}` : ''}
              </p>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
