import { useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Field, fieldClass, primaryBtn } from '../components/ui'
import { t } from '../i18n'
import { todayISO } from '../lib/dates'
import { uid } from '../lib/ids'
import { INITIAL_SRS } from '../lib/sm2'
import { ensurePack } from '../lib/studyPack'
import { useRevealActionScroll } from '../lib/useActionScroll'
import { useApp } from '../state/AppState'
import type { Card, Deck, ExamQuestion } from '../types'

export function TestDeckCreate() {
  const app = useApp()
  const navigate = useNavigate()
  const sources = app.decks.filter((deck) => deck.source !== 'test')
  const [selected, setSelected] = useState<string[]>([])
  const [count, setCount] = useState(10)
  const [limit, setLimit] = useState('')
  const [error, setError] = useState<string | null>(null)
  const createActionRef = useRef<HTMLButtonElement>(null)
  useRevealActionScroll(selected.length > 0, createActionRef)
  const available = useMemo(() => {
    return sources
      .filter((deck) => selected.includes(deck.id))
      .flatMap((deck) => ensurePack(deck).examQuestions.map((question) => ({ deck, question })))
  }, [selected, sources])

  const toggle = (id: string) => {
    setSelected((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]))
  }

  const create = async () => {
    if (selected.length === 0 || available.length === 0) {
      setError(t(app.locale, 'testNeedSource'))
      return
    }
    if (!Number.isFinite(count) || count < 1 || count > 40) {
      setError(t(app.locale, 'testNeedCount'))
      return
    }
    const picked = available.slice(0, Math.min(count, available.length))
    const questions: ExamQuestion[] = picked.map((item, index) => ({
      ...item.question,
      id: `${item.question.id}-${index}`,
      choices: item.question.choices.map((choice) => ({ ...choice })),
    }))
    const today = todayISO()
    const cards: Card[] = questions.map((question) => {
      const correct = question.choices.find((choice) => choice.id === question.correctChoiceId)
      return {
        id: uid('card'),
        front: question.prompt,
        back: correct?.text ?? question.explanation,
        explanation: question.explanation,
        due: today,
        ...INITIAL_SRS,
      }
    })
    const minutes = Number(limit)
    const deck: Deck = {
      id: uid('deck'),
      title: t(app.locale, 'testDeckLabel'),
      description: t(app.locale, 'testDeckDesc', { count: selected.length }),
      language: app.locale,
      source: 'test',
      sourceLabel: Number.isFinite(minutes) && minutes > 0 ? `limit:${Math.round(minutes)}` : '',
      demo: false,
      createdAt: new Date().toISOString(),
      cards,
      examQuestions: questions,
      studyGuide: null,
cert: sources.find((deck) => deck.id === selected[0])?.cert ?? '',
    }
    const saved = await app.addDeck(deck)
    if (saved === 'limit') {
      app.openUpgrade()
      return
    }
    navigate(`/deck/${deck.id}`)
  }

  return (
    <div data-testid="test-deck" className="mx-auto max-w-xl space-y-5">
      <h1 className="display">{t(app.locale, 'testTitle')}</h1>
      <p className="text-sm leading-relaxed text-muted">{t(app.locale, 'testBody')}</p>
      <fieldset className="motion-stagger space-y-2">
        <legend className="text-sm font-semibold">{t(app.locale, 'testSources')}</legend>
        {sources.map((deck) => (
          <label key={deck.id} className="flex min-h-11 items-center gap-3 rounded-2xl border border-line bg-card px-3">
            <input type="checkbox" checked={selected.includes(deck.id)} onChange={() => toggle(deck.id)} />
            <span>{deck.title}</span>
          </label>
        ))}
      </fieldset>
      <Field label={t(app.locale, 'testCount')}>
        <input className={fieldClass} type="number" min={1} max={40} value={count} onChange={(event) => setCount(Number(event.target.value))} />
      </Field>
      <Field label={t(app.locale, 'testLimit')}>
        <input className={fieldClass} type="number" min={1} value={limit} onChange={(event) => setLimit(event.target.value)} />
      </Field>
      {error ? <p className="text-sm font-semibold text-ember">{error}</p> : null}
      <button ref={createActionRef} type="button" className={primaryBtn} data-testid="test-create" onClick={() => void create()}>
        {t(app.locale, 'testCreate')}
      </button>
    </div>
  )
}
