import { Link, useParams } from 'react-router-dom'
import { legalDoc } from '../content/legal'
import { ghostBtn } from '../components/ui'
import { t } from '../i18n'
import { useApp } from '../state/AppState'

export function LegalPage() {
  const { kind } = useParams()
  const app = useApp()
  const key = kind === 'privacy' || kind === 'refunds' || kind === 'terms' ? kind : 'terms'
  const doc = legalDoc(key, app.locale)

  return (
    <article className="mx-auto max-w-2xl">
      <Link to="/" className={ghostBtn}>
        ← {t(app.locale, 'backHome')}
      </Link>
      <p className="mt-6 text-xs font-semibold uppercase tracking-[0.16em] text-ember">{doc.updated}</p>
      <h1 className="display mt-2">{doc.title}</h1>
      <div className="motion-stagger mt-6 space-y-6">
        {doc.sections.map((section) => (
          <section key={section.heading} className="rounded-[1.5rem] border border-line bg-card px-5 py-4">
            <h2 className="font-display text-[clamp(1.35rem,1.1rem+0.8vw,1.75rem)] leading-tight">{section.heading}</h2>
            <p className="lede mt-2 text-muted">{section.body}</p>
          </section>
        ))}
      </div>
    </article>
  )
}
