import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { t } from '../i18n'
import { uid } from '../lib/ids'
import { cx } from '../lib/cx'
import { formatClock } from '../lib/dates'
import { toMissed } from '../lib/missed'
import { QUESTION_LIMIT_MS, buildQuiz, scoreQuiz, type QuizAnswer, type QuizQuestion } from '../lib/quiz'
import { useRevealActionScroll, useScrollQuestionToStart } from '../lib/useActionScroll'
import { useApp } from '../state/AppState'
import { CountUp } from '../components/CountUp'
import type { ExamQuestion, Locale } from '../types'

const letters = ['A', 'B', 'C', 'D']

export function Quiz() {
  const { deckId } = useParams()
  const app = useApp()
  const deck = app.decks.find((item) => item.id === deckId)
  const [attempt, setAttempt] = useState(1)
  const [index, setIndex] = useState(0)
  const [phase, setPhase] = useState<'ask' | 'feedback' | 'done'>('ask')
  const [left, setLeft] = useState(QUESTION_LIMIT_MS)
  const [picked, setPicked] = useState<string | null>(null)
  const [answers, setAnswers] = useState<QuizAnswer[]>([])
  const lock = useRef(false)
  const recorded = useRef(false)
  const questionRef = useRef<HTMLDivElement>(null)
  const nextActionRef = useRef<HTMLButtonElement>(null)
  const doneRef = useRef<HTMLDivElement>(null)

  useRevealActionScroll(phase === 'feedback', nextActionRef)
  useScrollQuestionToStart(`${attempt}:${phase}:${index}`, questionRef, phase === 'ask')
  useScrollQuestionToStart(`done:${phase}`, doneRef, phase === 'done')
  const questions = useMemo(() => {
    if (!deck) return []
    return buildQuiz(
      deck.cards.map((card) => ({
        id: card.id,
        front: card.front,
        back: card.back,
        explanation: card.explanation,
      })),
      { seed: `${deck.id}:${attempt}`, language: deck.language, limit: 8 },
    )
  }, [deck, attempt])
  const questionsRef = useRef(questions)
  const indexRef = useRef(index)
  questionsRef.current = questions
  indexRef.current = index

  useEffect(() => {
    if (phase !== 'ask') return
    lock.current = false
    const started = Date.now()
    setLeft(QUESTION_LIMIT_MS)
    const id = window.setInterval(() => {
      const remaining = QUESTION_LIMIT_MS - (Date.now() - started)
      if (remaining <= 0) {
        window.clearInterval(id)
        if (lock.current) return
        lock.current = true
        const question = questionsRef.current[indexRef.current]
        if (!question) return
        setAnswers((current) => [...current, { cardId: question.cardId, correct: false, elapsedMs: QUESTION_LIMIT_MS }])
        setPicked(null)
        setLeft(0)
        setPhase('feedback')
        return
      }
      setLeft(remaining)
    }, 200)
    return () => window.clearInterval(id)
  }, [index, phase])

  useEffect(() => {
    if (phase !== 'done' || !deck || recorded.current) return
    recorded.current = true
    const score = scoreQuiz(answers)
    const when = new Date().toISOString()
    const addMissed = []
    const clearMissed = []
    for (const answer of answers) {
      const question = questions.find((item) => item.cardId === answer.cardId)
      if (!question) continue
      if (answer.correct) clearMissed.push({ deckId: deck.id, questionId: question.cardId })
      else addMissed.push(toMissed(deck.id, quizAsExam(question, deck.language), when))
    }
    app.recordOutcome({
      quiz: {
        id: uid('quiz'),
        deckId: deck.id,
        correct: score.correct,
        total: score.total,
        durationMs: answers.reduce((sum, answer) => sum + answer.elapsedMs, 0),
        createdAt: when,
      },
      addMissed,
      clearMissed,
    })
  }, [phase, answers, deck, app, questions])

  if (!deck) {
    return (
      <div className="study-shell mx-auto max-w-xl">
        <h1 className="display">{t(app.locale, 'deckMissing')}</h1>
        <Link to="/" className="mt-4 inline-block font-semibold text-ember">
          {t(app.locale, 'backHome')}
        </Link>
      </div>
    )
  }

  if (questions.length === 0) {
    return (
      <div className="study-shell mx-auto max-w-xl">
        <h1 className="display">{t(app.locale, 'quizEmpty')}</h1>
        <Link to={`/deck/${deck.id}`} className="mt-4 inline-block font-semibold text-ember">
          {t(app.locale, 'backLink')}
        </Link>
      </div>
    )
  }

  if (phase === 'done') {
    const score = scoreQuiz(answers)
    const missed = answers.filter((answer) => !answer.correct)
    const tone = score.percent >= 80 ? 'text-pine' : score.percent >= 50 ? 'text-ink' : 'text-ember'
    return (
      <div ref={doneRef} data-testid="quiz" className="study-shell mx-auto flex min-h-dvh max-w-xl flex-col">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-ember">{t(app.locale, 'timedQuiz')}</p>
        <h1 className="display mt-3">{t(app.locale, 'scoreTitle')}</h1>
        <p className={cx('display-xl mt-4', tone)}><CountUp value={score.percent} suffix="%" /></p>
        <p className="mt-2 text-muted">
          {t(app.locale, 'scoreLine', { correct: score.correct, total: score.total })}
          {' · '}
          {t(app.locale, 'avgTime', { count: score.avgSeconds })}
        </p>
        <h2 className="mt-8 font-display text-2xl">{missed.length === 0 ? t(app.locale, 'noneMissed') : t(app.locale, 'missedTitle')}</h2>
        <ul className="motion-stagger mt-3 space-y-2">
          {missed.map((answer) => {
            const card = deck.cards.find((item) => item.id === answer.cardId)
            return (
              <li key={answer.cardId} className="rounded-2xl bg-card px-4 py-3 text-sm">
                <p className="font-medium">{card?.front}</p>
                <p className="mt-1 text-muted">{card?.back}</p>
              </li>
            )
          })}
        </ul>
        <div className="mt-6 flex flex-wrap gap-3">
          {missed.length > 0 ? (
            <Link
              to={`/deck/${deck.id}/study?cards=${missed.map((answer) => answer.cardId).join(',')}`}
              className="btn btn-ink"
            >
              {t(app.locale, 'reviewMissed')}
            </Link>
          ) : null}
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              recorded.current = false
              setAnswers([])
              setIndex(0)
              setPicked(null)
              setPhase('ask')
              setAttempt((value) => value + 1)
            }}
          >
            {t(app.locale, 'tryAgain')}
          </button>
          <Link to="/drills" className="btn btn-secondary">
            {t(app.locale, 'openDrills')}
          </Link>
          <Link to={`/deck/${deck.id}`} className="btn btn-secondary">
            {t(app.locale, 'backLink')}
          </Link>
        </div>
      </div>
    )
  }

  const question = questions[index]
  const timedOut = phase === 'feedback' && picked === null
  const correctChoice = question.choices.find((choice) => choice.id === question.correctChoiceId)
  const ratio = Math.max(0, left / QUESTION_LIMIT_MS)

  const choose = (choiceId: string) => {
    if (lock.current || phase !== 'ask') return
    lock.current = true
    setAnswers((current) => [
      ...current,
      {
        cardId: question.cardId,
        correct: choiceId === question.correctChoiceId,
        elapsedMs: Math.max(0, QUESTION_LIMIT_MS - left),
      },
    ])
    setPicked(choiceId)
    setPhase('feedback')
  }

  return (
    <div ref={questionRef} data-testid="quiz" className="study-shell mx-auto flex min-h-dvh max-w-xl flex-col">
      <div className="flex items-center justify-between gap-3">
        <Link to={`/deck/${deck.id}`} className="text-sm font-semibold text-muted">
          ← {t(app.locale, 'backLink')}
        </Link>
        <p className="text-sm font-semibold">{t(app.locale, 'quizOf', { current: index + 1, total: questions.length })}</p>
      </div>
      <p className="mt-2 text-sm text-muted">{deck.title}</p>
      <div className="mt-4 flex items-end justify-between gap-4">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-ember">{t(app.locale, 'timedQuiz')}</p>
        <p
          data-testid="timer"
          aria-label={t(app.locale, 'timerLabel')}
          className={cx('font-display text-4xl tabular-nums', left <= 5_000 ? 'text-ember' : 'text-ink')}
        >
          {formatClock(left)}
        </p>
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-paper-deep">
        <div className={cx('h-full rounded-full', left <= 5_000 ? 'bg-ember' : 'bg-pine')} style={{ width: `${ratio * 100}%` }} />
      </div>
      <h1 className="card-face-text mt-6">{question.prompt}</h1>
      <div className="motion-stagger mt-5 grid gap-3" role="listbox" aria-label={question.prompt}>
        {question.choices.map((choice, choiceIndex) => {
          const isCorrect = choice.id === question.correctChoiceId
          const isPicked = choice.id === picked
          const revealed = phase === 'feedback'
          return (
            <button
              key={choice.id}
              type="button"
              disabled={phase !== 'ask'}
              onClick={() => choose(choice.id)}
              className={cx(
                'choice',
                !revealed && 'hover:border-ink',
                revealed && isCorrect && 'choice-correct border-pine bg-pine-soft',
                revealed && isPicked && !isCorrect && 'choice-wrong border-ember bg-rose',
                revealed && !isCorrect && !isPicked && 'border-line bg-card opacity-70',
              )}
            >
              <span className="mt-0.5 font-semibold">{letters[choiceIndex]}</span>
              <span>{choice.text}</span>
            </button>
          )
        })}
      </div>
      {phase === 'feedback' ? (
        <div className="answer-feedback mt-4 rounded-2xl bg-card p-4" role="status">
          <p className="font-semibold">
            {timedOut ? t(app.locale, 'timesUp') : picked === question.correctChoiceId ? t(app.locale, 'correct') : t(app.locale, 'incorrect')}
          </p>
          {picked !== question.correctChoiceId ? <p className="mt-2 text-sm">{correctChoice?.text}</p> : null}
          <p className="mt-2 text-sm leading-relaxed text-muted">{question.explanation}</p>
          <button
            ref={nextActionRef}
            type="button"
            className="btn btn-ink mt-4"
            data-testid="quiz-next"
            onClick={() => {
              if (index + 1 >= questions.length) setPhase('done')
              else {
                setIndex((value) => value + 1)
                setPicked(null)
                setPhase('ask')
              }
            }}
          >
            {index + 1 >= questions.length ? t(app.locale, 'seeScore') : t(app.locale, 'next')}
          </button>
        </div>
      ) : null}
    </div>
  )
}

function quizAsExam(question: QuizQuestion, language: Locale): ExamQuestion {
  return {
    id: question.cardId,
    prompt: question.prompt,
    choices: question.choices,
    correctChoiceId: question.correctChoiceId,
    explanation: question.explanation,
    topic: language === 'es' ? 'Cuestionario' : 'Quiz',
  }
}
