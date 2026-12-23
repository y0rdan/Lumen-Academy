import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { t } from '../i18n'
import { formatClock } from '../lib/dates'
import { cx } from '../lib/cx'
import { uid } from '../lib/ids'
import { toMissed } from '../lib/missed'
import { calculateReadiness, readinessKey, type ReadinessResult } from '../lib/readiness'
import { seededShuffle } from '../lib/seed'
import { ensurePack } from '../lib/studyPack'
import { useApp } from '../state/AppState'
import type { ExamMode, ExamQuestion } from '../types'

const letters = ['A', 'B', 'C', 'D']

interface Answer {
  questionId: string
  choiceId: string | null
  correct: boolean
  elapsedMs: number
}

export function ExamSimulator() {
  const { deckId } = useParams()
  const location = useLocation()
  const app = useApp()
  const deck = app.decks.find((item) => item.id === deckId)
  const saved = Boolean((location.state as { saved?: boolean } | null)?.saved)
  const pack = useMemo(() => (deck ? ensurePack(deck) : null), [deck])
  const questions = pack?.examQuestions ?? []
  const [mode, setMode] = useState<ExamMode | null>(null)
  const [order, setOrder] = useState<ExamQuestion[]>([])
  const [index, setIndex] = useState(0)
  const [phase, setPhase] = useState<'ask' | 'feedback' | 'review' | 'done'>('ask')
  const [picked, setPicked] = useState<string | null>(null)
  const [answers, setAnswers] = useState<Answer[]>([])
  const [left, setLeft] = useState(0)
  const [limit, setLimit] = useState(0)
  const started = useRef(0)
  const recorded = useRef(false)
  const lock = useRef(false)

  const readiness = useMemo(() => {
    if (!deck || !pack) return null
    return calculateReadiness({
      examAttempts: (app.progress.examAttempts ?? []).filter((attempt) => attempt.deckId === deck.id),
      quizAttempts: app.progress.quizAttempts.filter((attempt) => attempt.deckId === deck.id),
      bankTopics: [...new Set(pack.examQuestions.map((question) => question.topic))],
      missedOpen: (app.progress.missed ?? []).filter((item) => item.deckId === deck.id).length,
      missedCleared: (app.progress.masteredIds ?? []).filter((id) => id.startsWith(`${deck.id}:`)).length,
    })
  }, [app.progress, deck, pack])

  useEffect(() => {
    if (mode !== 'timed' || phase !== 'ask') return
    const tick = window.setInterval(() => {
      const remaining = limit - (Date.now() - started.current)
      if (remaining <= 0) {
        window.clearInterval(tick)
        setLeft(0)
        finishTimed()
        return
      }
      setLeft(remaining)
    }, 200)
    return () => window.clearInterval(tick)
    // finishTimed closes over the latest answers via the ref below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, phase, limit])

  const answersRef = useRef(answers)
  const orderRef = useRef(order)
  answersRef.current = answers
  orderRef.current = order

  const finishTimed = () => {
    const currentAnswers = answersRef.current
    const currentOrder = orderRef.current
    const byId = new Map(currentAnswers.map((answer) => [answer.questionId, answer]))
    const filled = currentOrder.map((question) => byId.get(question.id) ?? { questionId: question.id, choiceId: null, correct: false, elapsedMs: limit })
    setAnswers(filled)
    setPhase('review')
  }

  useEffect(() => {
    if (phase !== 'done' || !deck || !pack || !mode || recorded.current) return
    recorded.current = true
    const correct = answers.filter((answer) => answer.correct).length
    const topicMap = new Map<string, { correct: number; total: number }>()
    const addMissed = []
    const clearIds: Array<{ deckId: string; questionId: string }> = []
    const missedIds: string[] = []
    for (const answer of answers) {
      const question = order.find((item) => item.id === answer.questionId)
      if (!question) continue
      const stat = topicMap.get(question.topic) ?? { correct: 0, total: 0 }
      stat.total += 1
      if (answer.correct) {
        stat.correct += 1
        clearIds.push({ deckId: deck.id, questionId: question.id })
      } else {
        missedIds.push(question.id)
        addMissed.push(toMissed(deck.id, question, new Date().toISOString()))
      }
      topicMap.set(question.topic, stat)
    }
    const topicStats = [...topicMap.entries()].map(([topic, stat]) => ({ topic, ...stat }))
    const open = new Set((app.progress.missed ?? []).filter((item) => item.deckId === deck.id).map((item) => item.questionId))
    for (const item of clearIds) open.delete(item.questionId)
    for (const item of addMissed) open.add(item.questionId)
    const priorCleared = (app.progress.masteredIds ?? []).filter((id) => id.startsWith(`${deck.id}:`)).length
    const draft = {
      id: uid('exam'),
      deckId: deck.id,
      mode,
      correct,
      total: answers.length,
      durationMs: answers.reduce((sum, answer) => sum + answer.elapsedMs, 0),
      readiness: 0,
      topicStats,
      missedIds,
      createdAt: new Date().toISOString(),
    }
    const scored = calculateReadiness({
      examAttempts: [...(app.progress.examAttempts ?? []).filter((attempt) => attempt.deckId === deck.id), draft],
      quizAttempts: app.progress.quizAttempts.filter((attempt) => attempt.deckId === deck.id),
      bankTopics: [...new Set(pack.examQuestions.map((question) => question.topic))],
      missedOpen: open.size,
      missedCleared: priorCleared + clearIds.length,
    })
    app.recordOutcome({
      exam: { ...draft, readiness: scored.score },
      addMissed,
      clearMissed: clearIds,
    })
  }, [phase, answers, deck, pack, mode, order, app])

  if (!deck || !pack || !readiness) {
    return (
      <div className="mx-auto max-w-lg py-6">
        <h1 className="display">{t(app.locale, 'deckMissing')}</h1>
        <Link to="/exam" className="mt-4 inline-block font-semibold text-ember">
          {t(app.locale, 'pickSet')}
        </Link>
      </div>
    )
  }

  const start = (nextMode: ExamMode) => {
    const next = seededShuffle(questions, `${deck.id}:${nextMode}:${Date.now()}`)
    const customMinutes = deck.source === 'test' && deck.sourceLabel.startsWith('limit:') ? Number(deck.sourceLabel.slice(6)) : 0
    const budget = customMinutes > 0 ? Math.max(60_000, customMinutes * 60_000) : Math.min(15 * 60_000, Math.max(60_000, next.length * 75_000))
    recorded.current = false
    lock.current = false
    started.current = Date.now()
    setMode(nextMode)
    setOrder(next)
    setIndex(0)
    setAnswers([])
    setPicked(null)
    setLimit(budget)
    setLeft(budget)
    setPhase('ask')
  }

  const choose = (choiceId: string) => {
    if (phase !== 'ask' || lock.current) return
    const question = order[index]
    if (!question) return
    lock.current = true
    const correct = choiceId === question.correctChoiceId
    const elapsed = mode === 'timed' ? Math.max(0, limit - left) : Math.max(0, Date.now() - started.current)
    setAnswers((current) => [...current, { questionId: question.id, choiceId, correct, elapsedMs: elapsed }])
    setPicked(choiceId)
    if (mode === 'practice') setPhase('feedback')
    else if (index + 1 >= order.length) setPhase('review')
    else {
      setIndex((value) => value + 1)
      setPicked(null)
    }
  }

  useEffect(() => {
    lock.current = false
  }, [index, phase])

  if (!mode) {
    return (
      <div data-testid="exam-setup" className="space-y-6">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-ember">{t(app.locale, 'navExam')}</p>
        <h1 className="display">{deck.title}</h1>
        {saved ? <p className="banner banner-ok">{t(app.locale, 'savedBanner')}</p> : null}
        <ReadinessPanel result={readiness} locale={app.locale} attempted={(app.progress.examAttempts ?? []).some((attempt) => attempt.deckId === deck.id) || app.progress.quizAttempts.some((attempt) => attempt.deckId === deck.id)} />
        <p className="text-sm text-muted">{t(app.locale, 'questionsCount', { count: questions.length })}</p>
        {questions.length === 0 ? <p className="text-sm">{t(app.locale, 'examEmpty')}</p> : null}
        <div className="grid gap-3 sm:grid-cols-2">
          <button type="button" className="btn btn-primary" disabled={questions.length === 0} onClick={() => start('practice')}>
            {t(app.locale, 'startPractice')}
          </button>
          <button type="button" className="btn btn-ink" disabled={questions.length === 0} onClick={() => start('timed')}>
            {t(app.locale, 'startTimed')}
          </button>
        </div>
        <p className="flex flex-wrap gap-x-4 gap-y-2 text-sm font-semibold">
          <Link className="underline decoration-line underline-offset-4" to={`/deck/${deck.id}/guide`}>{t(app.locale, 'openGuide')}</Link>
          <Link className="underline decoration-line underline-offset-4" to="/drills">{t(app.locale, 'openDrills')}</Link>
          <Link className="underline decoration-line underline-offset-4" to={`/deck/${deck.id}/study`}>{t(app.locale, 'openCards')}</Link>
        </p>
      </div>
    )
  }

  if (phase === 'review' || phase === 'done') {
    const correct = answers.filter((answer) => answer.correct).length
    return (
      <div data-testid="exam-review" className="space-y-5">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-ember">{mode === 'timed' ? t(app.locale, 'modeTimed') : t(app.locale, 'modePractice')}</p>
        <h1 className="display">{phase === 'done' ? t(app.locale, 'examDone') : t(app.locale, 'examReviewTitle')}</h1>
        <p className="text-lg font-semibold">{t(app.locale, 'scoreLine', { correct, total: answers.length })}</p>
        {phase === 'done' ? <ReadinessPanel result={readiness} locale={app.locale} attempted /> : null}
        <ol className="space-y-3">
          {order.map((question, questionIndex) => {
            const answer = answers.find((item) => item.questionId === question.id)
            const correctChoice = question.choices.find((choice) => choice.id === question.correctChoiceId)
            return (
              <li key={question.id} className="rounded-3xl border border-line bg-card p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">{question.topic}</p>
                <p className="mt-1 font-medium">{questionIndex + 1}. {question.prompt}</p>
                <p className={cx('mt-2 text-sm font-semibold', answer?.correct ? 'text-pine' : 'text-ember')}>
                  {answer?.correct ? t(app.locale, 'correct') : t(app.locale, 'incorrect')}
                </p>
                {!answer?.correct ? <p className="mt-1 text-sm">{correctChoice?.text}</p> : null}
                <p className="mt-2 text-sm leading-relaxed text-muted">{question.explanation}</p>
              </li>
            )
          })}
        </ol>
        {phase === 'review' ? (
          <button type="button" className="btn btn-ink" onClick={() => setPhase('done')}>
            {t(app.locale, 'seeScore')}
          </button>
        ) : (
          <div className="flex flex-wrap gap-3">
            <button type="button" className="btn btn-primary" onClick={() => setMode(null)}>
              {t(app.locale, 'tryAgain')}
            </button>
            <Link to="/drills" className="btn btn-secondary">{t(app.locale, 'openDrills')}</Link>
          </div>
        )}
      </div>
    )
  }

  const question = order[index]
  if (!question) return null
  const revealed = phase === 'feedback'

  return (
    <div data-testid="exam-run" className="mx-auto max-w-xl">
      <div className="flex items-center justify-between gap-3">
        <button type="button" className="text-sm font-semibold text-muted" onClick={() => setMode(null)}>
          ← {t(app.locale, 'backLink')}
        </button>
        <p className="text-sm font-semibold">{t(app.locale, 'quizOf', { current: index + 1, total: order.length })}</p>
      </div>
      <div className="mt-3 flex items-end justify-between gap-3">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-ember">{mode === 'timed' ? t(app.locale, 'modeTimed') : t(app.locale, 'modePractice')}</p>
        {mode === 'timed' ? (
          <p data-testid="exam-timer" className={cx('font-display text-4xl tabular-nums', left <= 15_000 ? 'text-ember' : 'text-ink')} aria-label={t(app.locale, 'timerLabel')}>
            {formatClock(left)}
          </p>
        ) : (
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">{question.topic}</p>
        )}
      </div>
      <h1 className="card-face-text mt-5">{question.prompt}</h1>
      <div className="mt-5 grid gap-3">
        {question.choices.map((choice, choiceIndex) => {
          const isCorrect = choice.id === question.correctChoiceId
          const isPicked = choice.id === picked
          return (
            <button
              key={choice.id}
              type="button"
              disabled={phase !== 'ask'}
              onClick={() => choose(choice.id)}
              className={cx(
                'choice',
                !revealed && 'hover:border-ink',
                revealed && isCorrect && 'border-pine bg-pine-soft',
                revealed && isPicked && !isCorrect && 'border-ember bg-rose',
              )}
            >
              <span className="mt-0.5 font-semibold">{letters[choiceIndex]}</span>
              <span>{choice.text}</span>
            </button>
          )
        })}
      </div>
      {revealed ? (
        <div className="mt-4 rounded-2xl bg-card p-4" role="status">
          <p className="font-semibold">{picked === question.correctChoiceId ? t(app.locale, 'correct') : t(app.locale, 'incorrect')}</p>
          <p className="mt-2 text-sm leading-relaxed text-muted">{question.explanation}</p>
          <button
            type="button"
            className="btn btn-ink mt-4"
            onClick={() => {
              if (index + 1 >= order.length) setPhase('review')
              else {
                lock.current = false
                started.current = Date.now()
                setIndex((value) => value + 1)
                setPicked(null)
                setPhase('ask')
              }
            }}
          >
            {index + 1 >= order.length ? t(app.locale, 'seeScore') : t(app.locale, 'next')}
          </button>
        </div>
      ) : null}
      {mode === 'timed' && index + 1 === order.length ? null : mode === 'timed' ? (
        <button type="button" className="btn btn-secondary mt-4" onClick={finishTimed}>
          {t(app.locale, 'submitExam')}
        </button>
      ) : null}
    </div>
  )
}

export function ReadinessPanel({ result, locale, attempted }: { result: ReadinessResult; locale: 'en' | 'es'; attempted: boolean }) {
  return (
    <section data-testid="readiness-score" className="rounded-[1.75rem] border border-line bg-card p-5">
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">{t(locale, 'readinessTitle')}</p>
      <div className="mt-2 flex flex-wrap items-end gap-3">
        <p className="font-display text-6xl leading-none">{attempted ? `${result.score}%` : '—'}</p>
        <p className={cx('rounded-full px-3 py-1 text-sm font-semibold', result.status === 'exam_ready' ? 'bg-pine-soft text-pine' : result.status === 'getting_close' ? 'bg-gold-soft text-ink' : 'bg-rose text-ember-deep')}>
          {t(locale, readinessKey(result.status))}
        </p>
      </div>
      <p className="mt-2 text-sm text-muted">{attempted ? t(locale, 'readinessHint') : t(locale, 'noAttempts')}</p>
      <dl className="mt-4 grid grid-cols-3 gap-2 text-sm">
        {[
          [t(locale, 'accuracyLabel'), result.accuracy],
          [t(locale, 'coverageLabel'), result.coverage],
          [t(locale, 'masteryLabel'), result.mastery],
        ].map(([label, value]) => (
          <div key={String(label)} className="rounded-2xl bg-paper px-3 py-2">
            <dt className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</dt>
            <dd className="mt-1 font-display text-2xl">{value}%</dd>
          </div>
        ))}
      </dl>
      <div className="mt-4">
        <h2 className="text-sm font-semibold">{t(locale, 'weakAreas')}</h2>
        {result.weakAreas.length === 0 ? <p className="mt-1 text-sm text-muted">{t(locale, 'noWeak')}</p> : (
          <ul className="mt-2 space-y-2">
            {result.weakAreas.map((area) => (
              <li key={area.topic} className="rounded-2xl bg-rose px-3 py-2 text-sm">
                <span className="font-semibold">{t(locale, 'topicLine', { topic: area.topic, percent: area.accuracy })}</span>
                <span className="text-muted"> · {area.correct}/{area.total}</span>
              </li>
            ))}
          </ul>
        )}
        {result.uncovered.length > 0 ? (
          <p className="mt-2 text-sm text-muted">
            {t(locale, 'uncoveredLabel')}: {result.uncovered.slice(0, 4).join(', ')}
            {result.uncovered.length > 4 ? ` +${result.uncovered.length - 4}` : ''}
          </p>
        ) : null}
      </div>
    </section>
  )
}
