import { useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { CertBadge, Pill, primaryBtn, secondaryBtn } from '../components/ui'
import { DEMO_NOTES, createDemoSnapshot } from '../data/samples'
import { t, type MessageKey } from '../i18n'
import { cx } from '../lib/cx'
import { todayISO } from '../lib/dates'
import { isNativeApp } from '../lib/native'
import { calculateReadiness, readinessKey } from '../lib/readiness'
import { useApp } from '../state/AppState'
import { CountUp } from '../components/CountUp'
import type { Grade } from '../types'

const GRADES: Array<{ grade: Grade; key: MessageKey; className: string }> = [
  { grade: 'again', key: 'rateAgain', className: 'btn-secondary' },
  { grade: 'hard', key: 'rateHard', className: 'btn-secondary' },
  { grade: 'good', key: 'rateGood', className: 'btn-secondary' },
  { grade: 'easy', key: 'rateEasy', className: 'btn-secondary' },
]

function Step({
  n,
  id,
  title,
  body,
  to,
  children,
}: {
  n: number
  id: string
  title: string
  body: string
  to?: string
  children?: ReactNode
}) {
  const app = useApp()
  return (
    <section id={id} className="notebook demo-step rounded-3xl p-5 sm:p-6" aria-labelledby={`${id}-title`}>
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-ember">{t(app.locale, 'demoStep', { n })}</p>
      <h2 id={`${id}-title`} className="mt-1 font-display text-2xl sm:text-3xl">{title}</h2>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">{body}</p>
      {children ? <div className="mt-4">{children}</div> : null}
      {to ? (
        <Link to={to} className={cx(secondaryBtn, 'mt-5')}>
          {t(app.locale, 'demoOpenFeature')}
        </Link>
      ) : null}
    </section>
  )
}

export function Demo() {
  const app = useApp()
  const today = todayISO()
  const demo = useMemo(() => createDemoSnapshot(today), [today])
  const deck = demo.decks[0]!
  const questions = deck.examQuestions ?? []
  const guide = deck.studyGuide
  const [flipped, setFlipped] = useState(false)
  const [rated, setRated] = useState<Grade | null>(null)
  const [picked, setPicked] = useState<string | null>(null)
  const card = deck.cards[0]!
  const question = questions[0]!
  const missed = questions.find((item) => item.id === 'sec-q2') ?? questions[1]!
  const readiness = useMemo(
    () =>
      calculateReadiness({
        examAttempts: demo.progress.examAttempts,
        quizAttempts: demo.progress.quizAttempts,
        bankTopics: [...new Set(questions.map((item) => item.topic))],
        missedOpen: 2,
        missedCleared: 0,
      }),
    [demo, questions],
  )
  const examAttempt = demo.progress.examAttempts?.[0]
  const canUpgrade = app.plan !== 'pro' && !isNativeApp()

  return (
    <div data-testid="demo-page" className="demo-page motion-stagger mx-auto max-w-3xl space-y-4 sm:space-y-6">
      <header className="dashboard-hero">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-ember">{t(app.locale, 'navDemo')}</p>
        <h2 className="display mt-1 text-3xl sm:text-4xl">{t(app.locale, 'demoTitle')}</h2>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted">{t(app.locale, 'demoIntro')}</p>
      </header>

      <Step n={1} id="demo-create" title={t(app.locale, 'demoCreateTitle')} body={t(app.locale, 'demoCreateBody')} to="/create">
        <p className="text-sm font-semibold">{t(app.locale, 'demoNotesLabel')}</p>
        <pre className="demo-notes mt-2 whitespace-pre-wrap rounded-2xl border border-line bg-paper px-4 py-3 text-sm leading-relaxed">{DEMO_NOTES}</pre>
      </Step>

      <Step n={2} id="demo-deck" title={t(app.locale, 'demoDeckTitle')} body={t(app.locale, 'demoDeckBody')} to="/">
        <article className="deck-card rounded-3xl border border-line bg-card p-4 sm:p-5" data-testid="demo-sample-deck">
          <div className="flex flex-wrap items-center gap-2">
            <Pill className="bg-gold-soft text-ink">{t(app.locale, 'demoSampleBadge')}</Pill>
            <CertBadge code={deck.cert} />
          </div>
          <h3 className="mt-3 font-display text-2xl leading-tight">{deck.title}</h3>
          <p className="mt-1 text-sm text-muted">{deck.description}</p>
          <p className="mt-3 text-sm font-medium">
            {t(app.locale, 'demoDeckMeta', { cards: deck.cards.length, questions: questions.length, sections: guide?.sections.length ?? 0 })}
          </p>
        </article>
        <p className="mt-3 text-sm text-muted">{t(app.locale, 'demoSampleNote')}</p>
      </Step>

      <Step n={3} id="demo-cards" title={t(app.locale, 'demoCardsTitle')} body={t(app.locale, 'demoCardsBody')} to="/flashcards">
        <button
          type="button"
          className="demo-card block w-full rounded-3xl border border-line bg-card p-5 text-left shadow-sm"
          aria-pressed={flipped}
          data-testid="demo-flashcard"
          onClick={() => setFlipped((value) => !value)}
        >
          <span className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">
            {t(app.locale, flipped ? 'answer' : 'question')}
          </span>
          <span className="mt-2 block font-display text-xl leading-snug">{flipped ? card.back : card.front}</span>
          {flipped ? <span className="mt-2 block text-sm text-muted">{card.explanation}</span> : <span className="mt-3 block text-sm text-muted">{t(app.locale, 'demoCardsFlip')}</span>}
        </button>
        {flipped ? (
          <div className="mt-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {GRADES.map((item) => (
                <button
                  key={item.grade}
                  type="button"
                  className={cx('btn', item.className, rated === item.grade && 'demo-picked')}
                  aria-pressed={rated === item.grade}
                  onClick={() => setRated(item.grade)}
                >
                  {t(app.locale, item.key)}
                </button>
              ))}
            </div>
            {rated ? (
              <p className="mt-3 text-sm font-semibold" role="status">
                {t(app.locale, 'demoCardsRated', { grade: t(app.locale, GRADES.find((item) => item.grade === rated)!.key) })}
              </p>
            ) : null}
          </div>
        ) : null}
      </Step>

      <Step n={4} id="demo-exam" title={t(app.locale, 'demoExamTitle')} body={t(app.locale, 'demoExamBody')} to="/exam">
        <p className="text-sm font-semibold leading-relaxed">{question.prompt}</p>
        <div className="mt-3 grid gap-2">
          {question.choices.map((choice) => {
            const revealed = picked !== null
            const isCorrect = choice.id === question.correctChoiceId
            return (
              <button
                key={choice.id}
                type="button"
                disabled={revealed}
                onClick={() => setPicked(choice.id)}
                className={cx(
                  'qod-choice rounded-xl border border-line px-3 py-2 text-left text-sm',
                  revealed && isCorrect && 'qod-choice-correct border-pine bg-pine-soft',
                  revealed && choice.id === picked && !isCorrect && 'qod-choice-wrong border-ember bg-rose',
                )}
              >
                {choice.text}
              </button>
            )
          })}
        </div>
        <p className={cx('mt-3 text-sm', picked ? 'font-semibold' : 'text-muted')} role="status">
          {picked
            ? `${picked === question.correctChoiceId ? t(app.locale, 'correct') : t(app.locale, 'incorrect')}. ${question.explanation}`
            : t(app.locale, 'demoExamPick')}
        </p>
      </Step>

      <Step n={5} id="demo-guide" title={t(app.locale, 'demoGuideTitle')} body={t(app.locale, 'demoGuideBody')} to="/guide">
        {guide ? (
          <div className="rounded-2xl border border-line bg-card p-4">
            <p className="text-sm font-semibold">{t(app.locale, 'guideSummary')}</p>
            <p className="mt-1 text-sm leading-relaxed text-muted">{guide.summary}</p>
            {guide.sections[0] ? (
              <div className="mt-4">
                <h3 className="font-display text-lg">{guide.sections[0].title}</h3>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
                  {guide.sections[0].takeaways.map((item) => <li key={item}>{item}</li>)}
                </ul>
                <p className="mt-3 text-sm font-semibold">{t(app.locale, 'keyTerms')}</p>
                <dl className="mt-1 space-y-1 text-sm">
                  {guide.sections[0].terms.map((item) => (
                    <div key={item.term}>
                      <dt className="inline font-semibold">{item.term}: </dt>
                      <dd className="inline text-muted">{item.definition}</dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-3 rounded-xl bg-gold-soft px-3 py-2 text-sm">
                  <span className="font-semibold">{t(app.locale, 'examTips')}: </span>
                  {guide.sections[0].examTips[0]}
                </p>
              </div>
            ) : null}
          </div>
        ) : null}
      </Step>

      <Step n={6} id="demo-drills" title={t(app.locale, 'demoDrillsTitle')} body={t(app.locale, 'demoDrillsBody')} to="/drills">
        <div className="rounded-2xl border border-ember bg-rose px-4 py-3 text-ink">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-ember-deep">{t(app.locale, 'demoDrillsLabel')}</p>
          <p className="mt-1 text-sm font-semibold leading-relaxed">{missed.prompt}</p>
          <p className="mt-2 text-sm">
            <span className="font-semibold">{missed.choices.find((choice) => choice.id === missed.correctChoiceId)?.text}</span>
            {' — '}
            {missed.explanation}
          </p>
        </div>
      </Step>

      <Step n={7} id="demo-readiness" title={t(app.locale, 'demoReadinessTitle')} body={t(app.locale, 'demoReadinessBody')} to="/readiness">
        <div className="rounded-2xl border border-line bg-card p-4">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">{t(app.locale, 'demoReadinessSample')}</p>
          <p className="mt-1 flex items-baseline gap-3">
            <span className="font-display text-4xl" data-testid="demo-readiness-score"><CountUp value={readiness.score} suffix="%" /></span>
            <span className="text-sm font-semibold">{t(app.locale, readinessKey(readiness.status))}</span>
          </p>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-paper-deep" aria-hidden="true">
            <div className="progress-fill h-full rounded-full bg-pine" style={{ width: `${readiness.score}%` }} />
          </div>
          {examAttempt ? (
            <ul className="mt-4 space-y-1 text-sm">
              {examAttempt.topicStats.map((stat) => (
                <li key={stat.topic} className="flex justify-between gap-3">
                  <span>{stat.topic}</span>
                  <span className="font-semibold">{stat.correct}/{stat.total}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </Step>

      <Step n={8} id="demo-test" title={t(app.locale, 'demoTestTitle')} body={t(app.locale, 'demoTestBody')} to="/test" />

      <Step n={9} id="demo-pro" title={t(app.locale, 'demoProTitle')} body={t(app.locale, 'demoProBody')}>
        {canUpgrade ? (
          <button type="button" className={primaryBtn} onClick={() => app.openUpgrade()}>
            {t(app.locale, 'demoUpgrade')}
          </button>
        ) : null}
      </Step>

      <section className="dashboard-panel text-center">
        <h2 className="font-display text-2xl">{t(app.locale, 'demoCtaTitle')}</h2>
        <p className="mt-1 text-sm text-muted">{t(app.locale, 'demoCtaBody')}</p>
        <Link to="/create" className={cx(primaryBtn, 'mt-4')}>{t(app.locale, 'demoCtaCreate')}</Link>
      </section>
    </div>
  )
}
