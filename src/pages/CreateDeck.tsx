import { useEffect, useState, type Dispatch, type SetStateAction } from 'react'
import { useNavigate } from 'react-router-dom'
import { Field, fieldClass, primaryBtn, secondaryBtn } from '../components/ui'
import { resolveCert } from '../data/certs'
import { SAMPLE_NOTES_EN, SAMPLE_NOTES_ES } from '../data/samples'
import { t, type MessageKey } from '../i18n'
import { fetchHealth, generateDeck } from '../lib/clientApi'
import { cx } from '../lib/cx'
import { todayISO } from '../lib/dates'
import { uid } from '../lib/ids'
import { canCreateDeck } from '../lib/limits'
import { extractPdfText } from '../lib/pdf'
import { afterPaint, scrollAnchorToStart } from '../lib/scroll'
import { INITIAL_SRS } from '../lib/sm2'
import { useApp } from '../state/AppState'
import type { Deck, DeckSource, ExamQuestion, Locale, StudyGuide } from '../types'
import type { GenerateFailure, GenerateSuccess } from '../lib/generate'
import { buildStudyPack } from '../lib/studyPack'

type SourceTab = 'notes' | 'file'

interface DraftCard {
  key: string
  front: string
  back: string
  explanation: string
}

interface Draft {
  title: string
  description: string
  source: DeckSource
  sourceLabel: string
  language: Locale
  demo: boolean
  fallback: boolean
  truncated: boolean
  quotaExceeded?: boolean
  offlineFallback?: boolean
  cards: DraftCard[]
  examQuestions: ExamQuestion[]
  studyGuide: StudyGuide
}

const MAX_BYTES = 8 * 1024 * 1024

function errorKey(error: GenerateFailure['error']): MessageKey {
  if (error === 'empty') return 'errorEmpty'
  if (error === 'too_short') return 'errorShort'
  if (error === 'too_long') return 'errorTooLong'
  if (error === 'disabled') return 'errorDisabled'
  if (error === 'bad_url') return 'errorUrl'
  if (error === 'rate_limited') return 'errorRate'
  if (error === 'quota') return 'quotaBanner'
  if (error === 'captions') return 'captionsMissing'
  if (error === 'sign_in_required') return 'signInForModel'
  return 'errorGeneric'
}

export function CreateDeck() {
  const app = useApp()
  const navigate = useNavigate()
  const [tab, setTab] = useState<SourceTab>('notes')
  const [title, setTitle] = useState('')
  const [notes, setNotes] = useState('')
  const [fileName, setFileName] = useState('')
  const [fileText, setFileText] = useState('')
  const [fileKind, setFileKind] = useState<'pdf' | 'txt'>('txt')
  const [dragging, setDragging] = useState(false)
  const [extracting, setExtracting] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<MessageKey | null>(null)
  const [errorDetail, setErrorDetail] = useState<string | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [health, setHealth] = useState<'local' | 'model' | 'offline'>('local')
  const [modelNames, setModelNames] = useState<{ standard: string; pro: string } | null>(null)

  useEffect(() => {
    let cancelled = false
    void fetchHealth().then((result) => {
      if (cancelled) return
      setHealth(!result.online ? 'offline' : result.llmConfigured ? 'model' : 'local')
      setModelNames(result.models ?? null)
    })
    return () => {
      cancelled = true
    }
  }, [])

  const blocked = !canCreateDeck(app.decks, app.plan)
  const healthKey: MessageKey = health === 'model' ? 'healthModel' : health === 'offline' ? 'healthOffline' : 'healthLocal'

  const readFile = async (file: File) => {
    setError(null)
    setDraft(null)
    const ext = file.name.toLowerCase().split('.').pop()
    if (file.size > MAX_BYTES) {
      setError('errorTooBig')
      return
    }
    if (ext !== 'pdf' && ext !== 'txt') {
      setError('errorFileType')
      return
    }
    setExtracting(true)
    try {
      const text = ext === 'txt' ? await file.text() : await extractPdfText(await file.arrayBuffer())
      if (!text.trim()) {
        setError('errorPdf')
        setFileName('')
        setFileText('')
        return
      }
      setFileKind(ext)
      setFileName(file.name)
      setFileText(text)
    } catch {
      setError('errorPdf')
      setFileName('')
      setFileText('')
    } finally {
      setExtracting(false)
    }
  }

  const generate = async () => {
    setError(null)
    setErrorDetail(null)
    const sourceType: DeckSource = tab === 'notes' ? 'notes' : fileKind
    let text = tab === 'notes' ? notes : fileText
    let nextTitle = title.trim()
    setBusy(true)
    const result = await generateDeck(
      {
        sourceType,
        text,
        title: nextTitle || undefined,
        language: app.locale,
        cert: resolveCert('', nextTitle),
      },
      app.plan,
    )
    setBusy(false)
    if (!result.ok) {
      if (result.error === 'sign_in_required') app.openAuth('signin')
      setDraft(null)
      setError(errorKey(result.error))
      setErrorDetail(result.detail ?? null)
      return
    }
    if (result.signInRequired) {
      setError('signInForModel')
      app.openAuth('signin')
    }
    setDraft(toDraft(result))
    window.setTimeout(() => {
      afterPaint(() => {
        scrollAnchorToStart(document.getElementById('preview'))
      })
    }, 50)
  }

  const save = async () => {
    if (!draft) return
    if (blocked) {
      app.openUpgrade()
      return
    }
    const cards = draft.cards
      .map((card) => ({ ...card, front: card.front.trim(), back: card.back.trim(), explanation: card.explanation.trim() }))
      .filter((card) => card.front && card.back)
    if (cards.length < 3) {
      setError('errorShort')
      return
    }
    const today = todayISO()
    const deck: Deck = {
      id: uid('deck'),
      title: draft.title.trim() || (app.locale === 'es' ? 'Mazo de estudio' : 'Study deck'),
      description: draft.description,
      language: draft.language,
      source: draft.source,
      sourceLabel: draft.sourceLabel,
      cert: resolveCert('', draft.title),
      demo: draft.demo,
      createdAt: new Date().toISOString(),
      cards: cards.map((card) => ({
        id: uid('card'),
        front: card.front,
        back: card.back,
        explanation: card.explanation || card.back,
        ...INITIAL_SRS,
        due: today,
      })),
      examQuestions: draft.examQuestions,
      studyGuide: draft.studyGuide,
    }
    const saved = await app.addDeck(deck)
    if (saved === 'limit') {
      app.openUpgrade()
      return
    }
    navigate(`/deck/${deck.id}/exam`, { state: { saved: true } })
  }

  return (
    <div data-testid="create-deck" className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-4xl sm:text-5xl">{t(app.locale, 'createTitle')}</h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">{t(app.locale, 'createBody')}</p>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">{t(app.locale, 'youtubeUnsupported')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span data-testid="create-health" className="rounded-full bg-card px-3 py-1 text-xs font-semibold text-muted">{t(app.locale, healthKey)}</span>
          <span
            data-testid="create-model-tier"
            className={cx(
              'rounded-full px-3 py-1 text-xs font-semibold',
              app.plan === 'pro' ? 'bg-gold-soft text-ink' : 'bg-card text-muted',
            )}
          >
            {t(app.locale, app.plan === 'pro' ? 'createProModel' : 'createStandardModel')}
          </span>
        </div>
      </div>
      <p className="text-sm text-muted">{t(app.locale, app.plan === 'pro' ? 'createProModelHint' : 'createUpgradeModel')}</p>
      {health === 'model' && modelNames ? (
        <p className="text-sm text-muted">
          {t(app.locale, 'createModelName', { model: modelNames[app.plan === 'pro' ? 'pro' : 'standard'] })}
        </p>
      ) : null}
      <p className="text-sm text-muted">{t(app.locale, 'languageNote')}</p>

      <div className="motion-stagger grid gap-3 sm:grid-cols-3">
        {(
          [
            ['notes', 'tabNotes', 'tabNotesHint'],
            ['file', 'tabFile', 'tabFileHint'],
          ] as const
        ).map(([id, label, hint]) => (
          <button
            key={id}
            type="button"
            aria-pressed={tab === id}
            onClick={() => {
              setTab(id)
              setError(null)
            }}
            className={cx(
              'source-card rounded-3xl border px-4 py-4 text-left',
              tab === id ? 'border-ember bg-card shadow-sm' : 'border-line bg-card/60',
            )}
          >
            <span className="block font-semibold">{t(app.locale, label)}</span>
            <span className="mt-1 block text-sm leading-relaxed text-muted">{t(app.locale, hint)}</span>
          </button>
        ))}
      </div>

      <Field label={t(app.locale, 'titleLabel')}>
        <input
          className={fieldClass}
          value={title}
          placeholder={t(app.locale, 'titlePlaceholder')}
          onChange={(event) => setTitle(event.target.value)}
        />
      </Field>

      {tab === 'notes' ? (
        <Field label={t(app.locale, 'notesLabel')}>
          <textarea
            className={cx(fieldClass, 'min-h-52 resize-y')}
            value={notes}
            placeholder={t(app.locale, 'notesPlaceholder')}
            onChange={(event) => setNotes(event.target.value)}
          />
          <div className="mt-2 flex items-center justify-between gap-3 text-sm">
            <button
              type="button"
              className="font-semibold text-ember"
              onClick={() => {
                setNotes(app.locale === 'es' ? SAMPLE_NOTES_ES : SAMPLE_NOTES_EN)
                if (!title.trim()) setTitle(app.locale === 'es' ? 'Sinapsis' : 'Synapses')
              }}
            >
              {t(app.locale, 'trySample')}
            </button>
            <span className="text-muted">{t(app.locale, 'characters', { count: notes.trim().length })}</span>
          </div>
        </Field>
      ) : null}

      {tab === 'file' ? (
        <div
          className={cx(
            'drop-zone rounded-[1.75rem] border border-dashed px-5 py-8 text-center',
            dragging ? 'is-dragging border-ember bg-rose' : 'border-line bg-card/70',
          )}
          onDragOver={(event) => {
            event.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault()
            setDragging(false)
            const file = event.dataTransfer.files[0]
            if (file) void readFile(file)
          }}
        >
          <p className="font-display text-2xl">{extracting ? t(app.locale, 'extracting') : t(app.locale, 'fileDrop')}</p>
          <p className="mt-2 text-sm text-muted">{t(app.locale, 'tabFileHint')}</p>
          <label className={cx(secondaryBtn, 'mt-4 cursor-pointer')}>
            {t(app.locale, 'fileBrowse')}
            <input
              type="file"
              accept=".pdf,.txt,application/pdf,text/plain"
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0]
                if (file) void readFile(file)
                event.target.value = ''
              }}
            />
          </label>
          {fileName ? (
            <p className="mt-4 text-sm">
              <span className="font-semibold">{fileName}</span>
              <span className="text-muted"> · {t(app.locale, 'extracted', { count: fileText.trim().length })}</span>
              <button
                type="button"
                className="ml-3 font-semibold text-ember"
                onClick={() => {
                  setFileName('')
                  setFileText('')
                }}
              >
                {t(app.locale, 'removeFile')}
              </button>
            </p>
          ) : null}
        </div>
      ) : null}

      {error ? (
        <div role="alert" className="banner banner-error">
          <p>{t(app.locale, error)}</p>
          {errorDetail ? <p className="mt-2 text-xs font-normal">{t(app.locale, 'serverDetail')}: {errorDetail}</p> : null}
          {errorDetail ? <button type="button" className="mt-3 text-sm font-semibold underline" onClick={() => void generate()} disabled={busy || extracting}>{t(app.locale, 'retry')}</button> : null}
        </div>
      ) : null}

      <button type="button" className={primaryBtn} onClick={() => void generate()} disabled={busy || extracting}>
        {busy ? (
          <span role="status" className="generation-status">
            {t(app.locale, 'generating')}
            <span className="generation-dots" aria-hidden="true"><span /><span /><span /></span>
          </span>
        ) : t(app.locale, 'generate')}
      </button>

      {draft ? (
        <section id="preview" className="scroll-mt-24 space-y-4 motion-stagger">
          <div>
            <h2 className="font-display text-3xl">{t(app.locale, 'previewTitle')}</h2>
            <p className="mt-1 text-sm text-muted">{t(app.locale, 'previewBody')}</p>
          </div>
          {draft.demo ? <p className="rounded-2xl bg-gold-soft px-4 py-3 text-sm">{t(app.locale, 'demoBanner')}</p> : null}
          {draft.offlineFallback ? (
            <p className="rounded-2xl bg-gold-soft px-4 py-3 text-sm">{t(app.locale, 'offlineBanner')}</p>
          ) : null}
          {!draft.demo && draft.fallback && !draft.offlineFallback ? (
            <p className="rounded-2xl bg-pine-soft px-4 py-3 text-sm">{t(app.locale, 'localBanner')}</p>
          ) : null}
          {!draft.fallback ? <p className="rounded-2xl bg-pine-soft px-4 py-3 text-sm">{t(app.locale, 'llmBanner')}</p> : null}
          <p className="text-sm font-semibold text-pine">
            {t(app.locale, 'packReady', { questions: draft.examQuestions.length, sections: draft.studyGuide.sections.length })}
          </p>
          {draft.truncated ? <p className="text-sm text-muted">{t(app.locale, 'truncatedBanner')}</p> : null}
          {draft.quotaExceeded ? (
            <p role="status" className="rounded-2xl bg-gold-soft px-4 py-3 text-sm">{t(app.locale, 'quotaBanner')}</p>
          ) : null}
          <Field label={t(app.locale, 'titleLabel')}>
            <input
              className={fieldClass}
              value={draft.title}
              onChange={(event) => setDraft({ ...draft, title: event.target.value })}
            />
          </Field>
          <ol className="motion-stagger space-y-4">
            {draft.cards.map((card, index) => (
              <li key={card.key} className="rounded-3xl border border-line bg-card p-4">
                <div className="mb-3 flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                    {index + 1}
                  </p>
                  <button
                    type="button"
                    className="text-sm font-semibold text-ember"
                    onClick={() => setDraft({ ...draft, cards: draft.cards.filter((item) => item.key !== card.key) })}
                  >
                    {t(app.locale, 'removeCard')}
                  </button>
                </div>
                <label className="block text-sm font-semibold">
                  {t(app.locale, 'front')}
                  <input
                    className={cx(fieldClass, 'mt-1')}
                    value={card.front}
                    onChange={(event) => updateCard(setDraft, card.key, { front: event.target.value })}
                  />
                </label>
                <label className="mt-3 block text-sm font-semibold">
                  {t(app.locale, 'back')}
                  <textarea
                    className={cx(fieldClass, 'mt-1 min-h-20 resize-y')}
                    value={card.back}
                    onChange={(event) => updateCard(setDraft, card.key, { back: event.target.value })}
                  />
                </label>
                <label className="mt-3 block text-sm font-semibold">
                  {t(app.locale, 'explanation')}
                  <textarea
                    className={cx(fieldClass, 'mt-1 min-h-16 resize-y')}
                    value={card.explanation}
                    onChange={(event) => updateCard(setDraft, card.key, { explanation: event.target.value })}
                  />
                </label>
              </li>
            ))}
          </ol>
          {blocked ? <p className="text-sm font-medium text-ember-deep">{t(app.locale, 'overLimitBody')}</p> : null}
          <div className="flex flex-wrap gap-3">
            <button type="button" className={primaryBtn} onClick={() => void save()}>
              {blocked ? t(app.locale, 'upgradeToSave') : t(app.locale, 'saveDeck')}
            </button>
            <button type="button" className={secondaryBtn} onClick={() => setDraft(null)}>
              {t(app.locale, 'startOver')}
            </button>
          </div>
        </section>
      ) : null}
    </div>
  )
}

function toDraft(result: GenerateSuccess): Draft {
  const fallback = buildStudyPack({
    text: result.cards.map((card) => `${card.front}\n${card.back}\n${card.explanation}`).join('\n\n'),
    language: result.language,
    title: result.title,
    cards: result.cards,
    cert: resolveCert('', result.title),
  })
  return {
    title: result.title,
    description: result.description,
    source: result.sourceType,
    sourceLabel: result.sourceLabel,
    language: result.language,
    demo: result.demo,
    fallback: result.fallback,
    truncated: result.truncated,
    quotaExceeded: result.quotaExceeded,
    offlineFallback: result.offlineFallback,
    cards: result.cards.map((card) => ({ ...card, key: uid('draft') })),
    examQuestions: result.examQuestions?.length ? result.examQuestions : fallback.examQuestions,
    studyGuide: result.studyGuide?.sections?.length ? result.studyGuide : fallback.studyGuide,
  }
}

function updateCard(
  setDraft: Dispatch<SetStateAction<Draft | null>>,
  key: string,
  patch: Partial<DraftCard>,
) {
  setDraft((current) =>
    current
      ? { ...current, cards: current.cards.map((card) => (card.key === key ? { ...card, ...patch } : card)) }
      : current,
  )
}
