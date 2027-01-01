import { Link } from 'react-router-dom'
import { openMissCount } from '../lib/missed'
import { t, type MessageKey } from '../i18n'
import { calculateReadiness, readinessKey } from '../lib/readiness'
import { ensurePack } from '../lib/studyPack'
import { useApp } from '../state/AppState'

export function PickSet({ kind }: { kind: 'exam' | 'guide' | 'cards' }) {
  const app = useApp()
  const copy: Record<typeof kind, { title: MessageKey; body: MessageKey }> = {
    exam: { title: 'navExam', body: 'pickExamBody' },
    guide: { title: 'navGuide', body: 'pickGuideBody' },
    cards: { title: 'navFlashcards', body: 'pickCardsBody' },
  }
  const href = (id: string) => (kind === 'exam' ? `/deck/${id}/exam` : kind === 'guide' ? `/deck/${id}/guide` : `/deck/${id}/study`)

  return (
    <div data-testid={`pick-${kind}`} className="space-y-5">
      <h1 className="display">{t(app.locale, copy[kind].title)}</h1>
      <p className="max-w-xl text-sm leading-relaxed text-muted">{t(app.locale, copy[kind].body)}</p>
      {app.decks.length === 0 ? (
        <div className="empty-state rounded-3xl border border-dashed border-line bg-card px-5 py-8">
          <p className="text-sm text-muted">{t(app.locale, 'setsEmptyExam')}</p>
          <Link to="/create" className="btn btn-primary mt-4">{t(app.locale, 'heroCta')}</Link>
        </div>
      ) : (
        <ul className="motion-stagger grid gap-3">
          {app.decks.map((deck) => {
            const pack = ensurePack(deck)
            const readiness = calculateReadiness({
              examAttempts: (app.progress.examAttempts ?? []).filter((attempt) => attempt.deckId === deck.id),
              quizAttempts: app.progress.quizAttempts.filter((attempt) => attempt.deckId === deck.id),
              bankTopics: [...new Set(pack.examQuestions.map((question) => question.topic))],
              missedOpen: openMissCount(app.progress.missed ?? [], deck.id, pack.examQuestions),
              missedCleared: (app.progress.masteredIds ?? []).filter((id) => id.startsWith(`${deck.id}:`)).length,
            })
            const attempted = (app.progress.examAttempts ?? []).some((attempt) => attempt.deckId === deck.id)
            return (
              <li key={deck.id}>
                <Link to={href(deck.id)} className="pick-card flex min-h-11 flex-col gap-1 rounded-3xl border border-line bg-card px-4 py-4 hover:border-ink">
                  <span className="font-display text-2xl leading-tight">{deck.title}</span>
                  <span className="text-sm text-muted">
                    {kind === 'guide'
                      ? t(app.locale, 'sectionCount', { count: pack.studyGuide.sections.length })
                      : kind === 'cards'
                        ? t(app.locale, 'cardsCount', { count: deck.cards.length })
                        : attempted
                          ? `${readiness.score}% · ${t(app.locale, readinessKey(readiness.status))}`
                          : t(app.locale, 'questionsCount', { count: pack.examQuestions.length })}
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
      {kind === 'cards' ? (
        <Link to="/review" className="btn btn-secondary">{t(app.locale, 'startReview')}</Link>
      ) : null}
    </div>
  )
}
