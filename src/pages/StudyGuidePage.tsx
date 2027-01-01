import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { t } from '../i18n'
import { ensurePack } from '../lib/studyPack'
import { useApp } from '../state/AppState'
import type { GuideSection } from '../types'

export function StudyGuidePage() {
  const { deckId } = useParams()
  const app = useApp()
  const deck = app.decks.find((item) => item.id === deckId)
  const guide = useMemo(() => (deck ? ensurePack(deck).studyGuide : null), [deck])
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<string[] | null>(null)
  const sections = guide?.sections ?? []
  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return sections
    return sections.filter((section) => sectionBlob(section).includes(needle))
  }, [query, sections])
  const openIds = open ?? (visible[0] ? [visible[0].id] : [])

  if (!deck || !guide) {
    return (
      <div className="mx-auto max-w-lg py-6">
        <h1 className="display">{t(app.locale, 'deckMissing')}</h1>
        <Link to="/guide" className="mt-4 inline-block font-semibold text-ember">{t(app.locale, 'pickSet')}</Link>
      </div>
    )
  }

  const toggle = (id: string) => {
    setOpen(openIds.includes(id) ? openIds.filter((item) => item !== id) : [...openIds, id])
  }

  return (
    <div data-testid="study-guide" className="space-y-5">
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-pine">{t(app.locale, 'navGuide')}</p>
      <h1 className="display">{deck.title}</h1>
      <section className="rounded-[1.75rem] border border-line bg-card p-5">
        <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">{t(app.locale, 'guideSummary')}</h2>
        <p className="mt-2 text-base leading-relaxed">{guide.summary}</p>
      </section>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <label className="block min-w-0 flex-1 text-sm font-semibold">
          {t(app.locale, 'guideSearchLabel')}
          <input
            className="mt-1 w-full rounded-2xl border border-line bg-card px-3 py-3"
            value={query}
            placeholder={t(app.locale, 'guideSearch')}
            onChange={(event) => {
              setQuery(event.target.value)
              setOpen(null)
            }}
          />
        </label>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => setOpen(openIds.length === visible.length ? [] : visible.map((section) => section.id))}
        >
          {openIds.length === visible.length && visible.length > 0 ? t(app.locale, 'collapseAll') : t(app.locale, 'expandAll')}
        </button>
      </div>
      <p className="text-sm text-muted">{t(app.locale, 'sectionCount', { count: visible.length })}</p>
      {visible.length === 0 ? <p className="empty-state rounded-2xl bg-card px-4 py-3 text-sm">{t(app.locale, 'guideEmpty')}</p> : null}
      <div className="motion-stagger space-y-3">
        {visible.map((section) => {
          const expanded = openIds.includes(section.id)
          return (
            <section key={section.id} className="guide-section overflow-hidden rounded-3xl border border-line bg-card">
              <button type="button" className="flex min-h-11 w-full items-center justify-between gap-3 px-4 py-3 text-left" aria-expanded={expanded} onClick={() => toggle(section.id)}>
                <span className="font-display text-2xl leading-tight">{section.title}</span>
                <span className="text-sm font-semibold text-muted">{expanded ? '–' : '+'}</span>
              </button>
              {expanded ? (
                <div className="answer-feedback space-y-4 border-t border-line px-4 py-4">
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-ember">{t(app.locale, 'keyNotes')}</h3>
                    <ul className="mt-2 space-y-2 text-sm leading-relaxed">
                      {section.takeaways.map((note) => (
                        <li key={note} className="rounded-2xl bg-paper px-3 py-2">{note}</li>
                      ))}
                    </ul>
                  </div>
                  {section.terms.length > 0 ? (
                    <div>
                      <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">{t(app.locale, 'keyTerms')}</h3>
                      <dl className="mt-2 space-y-2">
                        {section.terms.map((term) => (
                          <div key={term.term}>
                            <dt className="font-semibold">{term.term}</dt>
                            <dd className="text-sm text-muted">{term.definition}</dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  ) : null}
                  {section.formulas.length > 0 ? (
                    <div>
                      <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">{t(app.locale, 'formulasLabel')}</h3>
                      <ul className="mt-2 space-y-1 text-sm font-medium">
                        {section.formulas.map((formula) => (
                          <li key={formula}>{formula}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  {section.examTips.length > 0 ? (
                    <div>
                      <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-pine">{t(app.locale, 'examTips')}</h3>
                      <ul className="mt-2 space-y-1 text-sm">
                        {section.examTips.map((tip) => (
                          <li key={tip}>{tip}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </section>
          )
        })}
      </div>
      <Link to={`/deck/${deck.id}/exam`} className="btn btn-primary">{t(app.locale, 'openExam')}</Link>
    </div>
  )
}

function sectionBlob(section: GuideSection): string {
  return [
    section.title,
    ...section.takeaways,
    ...section.terms.flatMap((term) => [term.term, term.definition]),
    ...section.formulas,
    ...section.examTips,
  ]
    .join(' ')
    .toLowerCase()
}
