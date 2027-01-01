import { useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { t } from '../i18n'
import { cx } from '../lib/cx'
import { advanceDrillQueue, buildDrillQueue, toMissed } from '../lib/missed'
import { calculateReadiness } from '../lib/readiness'
import { ensurePack } from '../lib/studyPack'
import { useRevealActionScroll, useScrollQuestionToStart } from '../lib/useActionScroll'
import { useApp } from '../state/AppState'
import type { DrillItem } from '../lib/missed'

const letters = ['A', 'B', 'C', 'D']

export function MissedDrills() {
  const app = useApp()
  const [picked, setPicked] = useState<string | null>(null)
  const [note, setNote] = useState<'correct' | 'again' | null>(null)
  const questionRef = useRef<HTMLDivElement>(null)
  const nextActionRef = useRef<HTMLButtonElement>(null)
  const packs = useMemo(() => app.decks.map((deck) => ({ deck, pack: ensurePack(deck) })), [app.decks])
  const weakTopicsByDeck = useMemo(() => {
    const map: Record<string, string[]> = {}
    for (const { deck, pack } of packs) {
      const result = calculateReadiness({
        examAttempts: (app.progress.examAttempts ?? []).filter((attempt) => attempt.deckId === deck.id),
        quizAttempts: app.progress.quizAttempts.filter((attempt) => attempt.deckId === deck.id),
        bankTopics: [...new Set(pack.examQuestions.map((question) => question.topic))],
        missedOpen: (app.progress.missed ?? []).filter((item) => item.deckId === deck.id).length,
        missedCleared: (app.progress.masteredIds ?? []).filter((id) => id.startsWith(`${deck.id}:`)).length,
      })
      map[deck.id] = result.weakAreas.map((area) => area.topic)
    }
    return map
  }, [app.progress, packs])
  const initial = useMemo(
    () =>
      buildDrillQueue({
        missed: app.progress.missed ?? [],
        masteredIds: app.progress.masteredIds ?? [],
        decks: packs.map(({ deck, pack }) => ({ id: deck.id, title: deck.title, examQuestions: pack.examQuestions })),
        weakTopicsByDeck,
        limit: 10,
      }),
    // Start a round from the queue present when the page opens or progress is reset.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [app.decks.length, app.progress.masteredIds?.length, app.progress.missed?.length],
  )
  const [queue, setQueue] = useState<DrillItem[]>(initial)
  const item = queue[0]
  const done = queue.length === 0
  useRevealActionScroll(Boolean(note), nextActionRef)
  useScrollQuestionToStart(item?.key ?? 'done', questionRef, !note)

  const answer = (choiceId: string) => {
    if (!item || picked) return
    const correct = choiceId === item.question.correctChoiceId
    setPicked(choiceId)
    setNote(correct ? 'correct' : 'again')
    if (correct) {
      app.recordOutcome({ clearMissed: [{ deckId: item.deckId, questionId: item.question.id }] })
    } else {
      app.recordOutcome({ addMissed: [toMissed(item.deckId, item.question, new Date().toISOString())] })
    }
  }

  return (
    <div data-testid="drills" className="mx-auto max-w-xl space-y-5">
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-ember">{t(app.locale, 'navDrills')}</p>
      <h1 className="display">{t(app.locale, 'drillsTitle')}</h1>
      <p className="text-sm font-semibold">{t(app.locale, 'missedBadge', { count: app.progress.missed?.length ?? 0 })}</p>
      {done || !item ? (
        <div className="empty-state rounded-3xl border border-dashed border-line bg-card px-5 py-8">
          <p className="text-sm leading-relaxed text-muted">{t(app.locale, 'drillsEmpty')}</p>
          <Link to="/exam" className="btn btn-primary mt-4">{t(app.locale, 'openExam')}</Link>
        </div>
      ) : (
        <div ref={questionRef}>
          <p className="text-sm text-muted">{t(app.locale, 'drillsLeft', { count: queue.length })} · {item.deckTitle}</p>
          <p className="mt-2 text-xs font-semibold uppercase tracking-wide text-muted">{item.fromMiss ? t(app.locale, 'fromMiss') : t(app.locale, 'weakDrill')} · {item.question.topic}</p>
          <h2 className="card-face-text mt-3">{item.question.prompt}</h2>
          <div className="motion-stagger mt-4 grid gap-3">
            {item.question.choices.map((choice, index) => {
              const revealed = picked !== null
              const isCorrect = choice.id === item.question.correctChoiceId
              return (
                <button
                  key={choice.id}
                  type="button"
                  disabled={revealed}
                  onClick={() => answer(choice.id)}
                  className={cx(
                    'choice',
                    revealed && isCorrect && 'choice-correct border-pine bg-pine-soft',
                    revealed && choice.id === picked && !isCorrect && 'choice-wrong border-ember bg-rose',
                  )}
                >
                  <span className="font-semibold">{letters[index]}</span>
                  <span>{choice.text}</span>
                </button>
              )
            })}
          </div>
          {note ? (
            <div className="answer-feedback mt-4 rounded-2xl bg-card p-4" role="status">
              <p className="font-semibold">{note === 'correct' ? t(app.locale, 'drillCorrect') : t(app.locale, 'drillAgain')}</p>
              <p className="mt-2 text-sm leading-relaxed text-muted">{item.question.explanation}</p>
              <button
                ref={nextActionRef}
                type="button"
                className="btn btn-ink mt-4"
                data-testid="drill-next"
                onClick={() => {
                  setQueue((current) => advanceDrillQueue(current, item.key, note === 'correct'))
                  setPicked(null)
                  setNote(null)
                }}
              >
                {t(app.locale, 'next')}
              </button>
            </div>
          ) : null}
        </div>
      )}
    </div>
  )
}
