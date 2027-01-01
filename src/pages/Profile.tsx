import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { MotionToggle } from '../components/MotionToggle'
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
  const [message, setMessage] = useState('')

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

  if (app.session.mode !== 'account') {
    return (
      <div className="profile-page motion-stagger">
        <header className="profile-hero">
          <p className="profile-kicker">{t(app.locale, 'account')}</p>
          <h1 className="display text-4xl">{t(app.locale, 'profileTitle')}</h1>
        </header>
        <section className="notebook profile-card">
          <p className="text-sm leading-relaxed text-muted">{t(app.locale, 'authIntro')}</p>
          <div className="profile-actions mt-6">
            <button type="button" className={`${primaryBtn} btn-block sm:w-auto`} onClick={() => app.openAuth('signin')}>
              {t(app.locale, 'signIn')}
            </button>
            {!isNativeApp() ? (
              <button type="button" className={`${secondaryBtn} btn-block sm:w-auto`} data-testid="profile-upgrade" onClick={() => app.openUpgrade()}>
                {t(app.locale, 'profileUpgrade')}
              </button>
            ) : null}
          </div>
        </section>
        <section className="notebook profile-card">
          <MotionToggle />
        </section>
      </div>
    )
  }

  const plan = user?.plan ?? app.session.plan
  const planStatus = user?.planStatus ?? app.session.planStatus ?? 'none'
  const isPro = plan === 'pro' && ['active', 'trialing', 'past_due'].includes(planStatus)
  const trialing = isPro && planStatus === 'trialing'
  const accountEmail = user?.email || app.session.email || email
  const save = async () => {
    setBusy(true)
    setMessage('')
    const result = await updateAccount({ email, password, currentPassword })
    setBusy(false)
    if (!result.ok) {
      setMessage(result.error === 'email_taken'
        ? t(app.locale, 'authTaken')
        : result.error === 'weak_password'
          ? t(app.locale, 'authWeak')
          : t(app.locale, 'authGeneric'))
      return
    }
    setUser(result.user ?? user)
    setPassword('')
    setCurrentPassword('')
    setMessage(t(app.locale, 'profileSaved'))
    app.reload()
  }

  const nativeBilling = isNativeApp()
  const manageBilling = async () => {
    if (nativeBilling) return
    setBusy(true)
    if (!isPro) {
      app.openUpgrade()
      setBusy(false)
      return
    }
    const result = await openPortal()
    setBusy(false)
    if (result.ok) window.location.assign(result.url)
  }

  return (
    <div className="profile-page motion-stagger" data-testid="profile-page">
      <header className="profile-hero">
        <p className="profile-kicker">{t(app.locale, 'account')}</p>
        <h1 className="display text-4xl">{t(app.locale, 'profileTitle')}</h1>
      </header>

      <section className="notebook profile-card" aria-labelledby="profile-account-heading">
        <h2 id="profile-account-heading" className="font-display text-2xl">{t(app.locale, 'account')}</h2>
        <p className="mt-3 text-base font-semibold break-all">{accountEmail}</p>
        <p className="mt-1 text-sm text-muted">{t(app.locale, 'storageAccount')}</p>
        <div className="profile-actions mt-6">
          <button
            type="button"
            className={`${secondaryBtn} btn-block sm:w-auto`}
            data-testid="profile-sign-out"
            onClick={() => void app.signOutAccount()}
          >
            {t(app.locale, 'profileSignOut')}
          </button>
        </div>
      </section>

      <section className="notebook profile-card" aria-labelledby="profile-membership-heading">
        <h2 id="profile-membership-heading" className="font-display text-2xl">{t(app.locale, 'profileMembership')}</h2>
        <dl className="mt-6 grid gap-4 sm:grid-cols-2">
          <div className="profile-stat">
            <dt className="text-sm text-muted">{t(app.locale, 'profileStatus')}</dt>
            <dd className="mt-2 text-lg font-semibold">
              {trialing ? t(app.locale, 'profileTrial') : isPro ? t(app.locale, 'profileMemberPro') : t(app.locale, 'profileMemberFree')}
            </dd>
          </div>
          {isPro ? (
            <div className="profile-stat">
              <dt className="text-sm text-muted">{t(app.locale, trialing ? 'profileTrialEnds' : 'profileRenewal')}</dt>
              <dd className="mt-2 text-lg font-semibold">
                {user?.currentPeriodEnd ? new Date(user.currentPeriodEnd).toLocaleDateString(app.locale) : user?.planStatus ?? ''}
              </dd>
            </div>
          ) : null}
        </dl>
        {trialing ? <p className="mt-5 text-sm leading-relaxed text-muted">{t(app.locale, 'profileTrialHint')}</p> : null}
        {isPro ? <p className="mt-4 text-sm leading-relaxed text-muted">{t(app.locale, 'createProModelHint')}</p> : null}
        <p className="mt-5 text-sm leading-relaxed text-muted">{t(app.locale, nativeBilling ? 'nativeBillingBody' : 'profileCancelHint')}</p>
        {nativeBilling ? (
          <p className="mt-3 text-sm leading-relaxed text-muted">{t(app.locale, 'nativeBillingHint')}</p>
        ) : (
          <button type="button" className={`${primaryBtn} btn-block mt-6 sm:w-auto`} data-testid={isPro ? 'profile-manage-billing' : 'profile-upgrade'} onClick={() => void manageBilling()} disabled={busy}>
            {isPro ? t(app.locale, 'profileManageBilling') : t(app.locale, 'profileUpgrade')}
          </button>
        )}
      </section>

      <section className="notebook profile-card" aria-labelledby="profile-details-heading">
        <h2 id="profile-details-heading" className="font-display text-2xl">{t(app.locale, 'profileDetails')}</h2>
        <div className="mt-6 grid gap-5">
          <label className="block">
            <span className="text-sm font-semibold">{t(app.locale, 'profileEmail')}</span>
            <input className={`${fieldClass} mt-2`} type="email" data-testid="profile-email" value={email} onChange={(event) => setEmail(event.target.value)} />
          </label>
          <label className="block">
            <span className="text-sm font-semibold">{t(app.locale, 'profilePassword')}</span>
            <input className={`${fieldClass} mt-2`} type="password" value={password} onChange={(event) => setPassword(event.target.value)} />
            <span className="mt-2 block text-sm leading-relaxed text-muted">{t(app.locale, 'profilePasswordOptional')}</span>
          </label>
          <label className="block">
            <span className="text-sm font-semibold">{t(app.locale, 'profileCurrentPassword')}</span>
            <input className={`${fieldClass} mt-2`} type="password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} />
          </label>
          {message ? <p className="text-sm font-semibold" role="status">{message}</p> : null}
          <button type="button" className={`${primaryBtn} btn-block sm:w-auto`} onClick={() => void save()} disabled={busy || !email || !currentPassword}>
            {busy ? t(app.locale, 'authWorking') : t(app.locale, 'profileSave')}
          </button>
        </div>
      </section>

      <section className="notebook profile-card">
        <MotionToggle />
      </section>

      <p className="profile-legal">
        <Link className="font-semibold underline decoration-line underline-offset-4" to="/legal/terms">{t(app.locale, 'terms')}</Link>
      </p>
    </div>
  )
}
