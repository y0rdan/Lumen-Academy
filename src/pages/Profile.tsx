import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { fieldClass, primaryBtn, secondaryBtn } from '../components/ui'
import { t } from '../i18n'
import { fetchMe, openPortal, updateAccount, type AccountUser } from '../lib/accountApi'
import { isNativeApp } from '../lib/native'
import { useApp } from '../state/AppState'

export function Profile() {
  const app = useApp()
  const [user, setUser] = useState<AccountUser | null>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [currentPassword, setCurrentPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [formMessage, setFormMessage] = useState('')
  const [formError, setFormError] = useState(false)
  const [billingMessage, setBillingMessage] = useState('')
  const [billingError, setBillingError] = useState(false)

  useEffect(() => {
    if (app.session.mode !== 'account') {
      setUser(null)
      setEmail('')
      return
    }
    setEmail(app.session.email ?? '')
    let cancelled = false
    void fetchMe().then((account) => {
      if (cancelled) return
      setUser(account)
      setEmail(account?.email ?? app.session.email ?? '')
    })
    return () => {
      cancelled = true
    }
  }, [app.session.mode, app.session.userId, app.session.email])

  const nativeBilling = isNativeApp()

  if (app.session.mode !== 'account') {
    return (
      <div className="profile-page" data-testid="profile-page">
        <header className="profile-hero">
          <div>
            <p className="profile-kicker">{t(app.locale, 'account')}</p>
            <h1 className="display mt-2 text-4xl">{t(app.locale, 'profileTitle')}</h1>
            <p className="mt-3 max-w-xl text-base leading-relaxed text-muted">{t(app.locale, 'authIntro')}</p>
          </div>
          <span className="profile-avatar" aria-hidden="true">L</span>
        </header>
        <section className="notebook profile-card profile-guest-card">
          <div className="profile-card-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20 21a8 8 0 0 0-16 0" />
              <circle cx="12" cy="8" r="4" />
            </svg>
          </div>
          <div>
            <h2 className="font-display text-2xl">{t(app.locale, 'account')}</h2>
            <p className="mt-2 max-w-lg text-sm leading-relaxed text-muted">{t(app.locale, 'authIntro')}</p>
            <button type="button" className={`${primaryBtn} mt-5`} onClick={() => app.openAuth('signin')}>
              {t(app.locale, 'signIn')}
            </button>
          </div>
        </section>
        <p className="profile-legal">
          <Link className="font-semibold underline decoration-line underline-offset-4" to="/legal/terms">{t(app.locale, 'terms')}</Link>
        </p>
      </div>
    )
  }

  const plan = user?.plan ?? app.session.plan
  const planStatus = user?.planStatus ?? app.session.planStatus ?? 'none'
  const isPro = plan === 'pro' && ['active', 'trialing', 'past_due'].includes(planStatus)
  const trialing = isPro && planStatus === 'trialing'
  const accountEmail = user?.email || app.session.email || email
  const periodEnd = user?.currentPeriodEnd ? new Date(user.currentPeriodEnd) : null
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setBusy(true)
    setFormMessage('')
    setFormError(false)
    const result = await updateAccount({ email, password, currentPassword })
    setBusy(false)
    if (!result.ok) {
      setFormError(true)
      setFormMessage(
        result.error === 'email_taken'
          ? t(app.locale, 'authTaken')
          : result.error === 'weak_password'
            ? t(app.locale, 'authWeak')
            : t(app.locale, 'authGeneric'),
      )
      return
    }
    setUser(result.user ?? user)
    setPassword('')
    setCurrentPassword('')
    setFormMessage(t(app.locale, 'profileSaved'))
    app.reload()
  }

  const manageBilling = async () => {
    setBillingMessage('')
    setBillingError(false)
    if (nativeBilling) return
    if (!isPro) {
      app.openUpgrade()
      return
    }
    setBusy(true)
    const result = await openPortal()
    setBusy(false)
    if (result.ok) {
      window.location.assign(result.url)
      return
    }
    setBillingError(true)
    setBillingMessage(t(app.locale, result.error === 'billing_disabled' ? 'billingDisabled' : 'authGeneric'))
  }

  return (
    <div className="profile-page" data-testid="profile-page">
      <header className="profile-hero">
        <div>
          <p className="profile-kicker">{t(app.locale, 'account')}</p>
          <h1 className="display mt-2 text-4xl">{t(app.locale, 'profileTitle')}</h1>
          <p className="mt-3 max-w-xl text-base leading-relaxed text-muted">{t(app.locale, 'profileDetails')}</p>
        </div>
        <div className="profile-hero-account">
          <span className="profile-avatar" aria-hidden="true">{accountEmail.slice(0, 1).toUpperCase() || 'L'}</span>
          <div className="min-w-0">
            <p className="text-sm font-semibold">{accountEmail}</p>
            <span className={isPro ? 'profile-plan-badge profile-plan-pro' : 'profile-plan-badge'}>
              {isPro ? t(app.locale, 'proPlanLabel') : t(app.locale, 'freePlanLabel')}
            </span>
          </div>
        </div>
      </header>

      <div className="profile-layout">
        <section className="notebook profile-card profile-membership" aria-labelledby="profile-membership-heading">
          <div className="profile-card-heading">
            <div className="profile-card-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z" />
              </svg>
            </div>
            <div>
              <p className="profile-card-eyebrow">{t(app.locale, 'accountPlan')}</p>
              <h2 id="profile-membership-heading" className="mt-1 font-display text-2xl">{t(app.locale, 'profileMembership')}</h2>
            </div>
          </div>
          <div className="profile-membership-status">
            <span className={isPro ? 'profile-status-dot profile-status-pro' : 'profile-status-dot'} />
            <p className="text-lg font-semibold">
              {trialing ? t(app.locale, 'profileTrial') : isPro ? t(app.locale, 'profileMemberPro') : t(app.locale, 'profileMemberFree')}
            </p>
          </div>
          {isPro ? (
            <div className="profile-period">
              <span className="text-sm text-muted">{t(app.locale, trialing ? 'profileTrialEnds' : 'profileRenewal')}</span>
              <span className="text-sm font-semibold">
                {periodEnd && Number.isFinite(periodEnd.getTime()) ? periodEnd.toLocaleDateString(app.locale) : planStatus}
              </span>
            </div>
          ) : (
            <p className="mt-3 text-sm leading-relaxed text-muted">{t(app.locale, 'profileCancelHint')}</p>
          )}
          {trialing ? <p className="mt-4 text-sm leading-relaxed text-muted">{t(app.locale, 'profileTrialHint')}</p> : null}
          {isPro ? <p className="mt-4 text-sm leading-relaxed text-muted">{t(app.locale, 'createProModelHint')}</p> : null}
          <p className="mt-4 text-sm leading-relaxed text-muted">{t(app.locale, nativeBilling ? 'nativeBillingBody' : 'profileCancelHint')}</p>
          {nativeBilling ? (
            <p className="mt-3 rounded-xl bg-paper/70 p-3 text-sm leading-relaxed text-muted">{t(app.locale, 'nativeBillingHint')}</p>
          ) : (
            <button type="button" className={`${isPro ? secondaryBtn : primaryBtn} mt-5 w-full`} onClick={() => void manageBilling()} disabled={busy}>
              {isPro ? t(app.locale, 'profileManageBilling') : t(app.locale, 'profileUpgrade')}
            </button>
          )}
          {billingMessage ? <p className={billingError ? 'profile-feedback profile-feedback-error' : 'profile-feedback'} role={billingError ? 'alert' : 'status'}>{billingMessage}</p> : null}
        </section>

        <section className="notebook profile-card profile-account-card" aria-labelledby="profile-account-heading">
          <div className="profile-card-heading">
            <div className="profile-card-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 6h16v12H4z" />
                <path d="m4 7 8 6 8-6" />
              </svg>
            </div>
            <div>
              <p className="profile-card-eyebrow">{t(app.locale, 'account')}</p>
              <h2 id="profile-account-heading" className="mt-1 font-display text-2xl">{t(app.locale, 'profileEmail')}</h2>
            </div>
          </div>
          <p className="profile-account-email break-all">{accountEmail}</p>
          <p className="mt-2 text-sm leading-relaxed text-muted">{t(app.locale, 'storageAccount')}</p>
          <button type="button" className={`${secondaryBtn} mt-5 w-full`} data-testid="profile-sign-out" onClick={() => void app.signOutAccount()}>
            {t(app.locale, 'profileSignOut')}
          </button>
        </section>

        <section className="notebook profile-card profile-details-card" aria-labelledby="profile-details-heading">
          <div className="profile-card-heading">
            <div className="profile-card-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z" />
                <path d="m19.4 15 .1.1a1.8 1.8 0 0 1-2.5 2.5l-.1-.1a1.8 1.8 0 0 0-3 .9v.2a1.8 1.8 0 0 1-3.6 0v-.2a1.8 1.8 0 0 0-3-.9l-.1.1a1.8 1.8 0 1 1-2.5-2.5l.1-.1a1.8 1.8 0 0 0-.9-3H3.7a1.8 1.8 0 0 1 0-3.6h.2a1.8 1.8 0 0 0 .9-3l-.1-.1a1.8 1.8 0 1 1 2.5-2.5l.1.1a1.8 1.8 0 0 0 3-.9v-.2a1.8 1.8 0 0 1 3.6 0v.2a1.8 1.8 0 0 0 3 .9l.1-.1a1.8 1.8 0 1 1 2.5 2.5l-.1.1a1.8 1.8 0 0 0 .9 3h.2a1.8 1.8 0 0 1 0 3.6h-.2a1.8 1.8 0 0 0-.9 3Z" />
              </svg>
            </div>
            <div>
              <p className="profile-card-eyebrow">{t(app.locale, 'profileDetails')}</p>
              <h2 id="profile-details-heading" className="mt-1 font-display text-2xl">{t(app.locale, 'profileDetails')}</h2>
            </div>
          </div>
          <form className="profile-form" onSubmit={(event) => void save(event)}>
            <label className="block">
              <span className="text-sm font-semibold">{t(app.locale, 'profileEmail')}</span>
              <input className={`${fieldClass} mt-2`} type="email" autoComplete="email" required data-testid="profile-email" value={email} onChange={(event) => setEmail(event.target.value)} />
            </label>
            <label className="block">
              <span className="text-sm font-semibold">{t(app.locale, 'profilePassword')}</span>
              <input className={`${fieldClass} mt-2`} type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} />
              <span className="mt-2 block text-sm leading-relaxed text-muted">{t(app.locale, 'profilePasswordOptional')}</span>
            </label>
            <label className="block">
              <span className="text-sm font-semibold">{t(app.locale, 'profileCurrentPassword')}</span>
              <input className={`${fieldClass} mt-2`} type="password" autoComplete="current-password" required value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} />
            </label>
            {formMessage ? <p className={formError ? 'profile-feedback profile-feedback-error' : 'profile-feedback'} role={formError ? 'alert' : 'status'}>{formMessage}</p> : null}
            <button type="submit" className={`${primaryBtn} w-full`} disabled={busy || !email || !currentPassword}>
              {busy ? t(app.locale, 'authWorking') : t(app.locale, 'profileSave')}
            </button>
          </form>
        </section>
      </div>

      <p className="profile-legal">
        <Link className="font-semibold underline decoration-line underline-offset-4" to="/legal/terms">{t(app.locale, 'terms')}</Link>
      </p>
    </div>
  )
}
