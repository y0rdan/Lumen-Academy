import { useEffect, useState } from 'react'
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
  const [message, setMessage] = useState('')

  useEffect(() => {
    void fetchMe().then((account) => {
      setUser(account)
      setEmail(account?.email ?? '')
    })
  }, [])

  if (app.session.mode !== 'account') {
    return (
      <section className="notebook rounded-[2rem] px-5 py-6 sm:px-8 sm:py-8">
        <h1 className="display text-3xl">{t(app.locale, 'profileTitle')}</h1>
        <p className="mt-3 text-sm text-muted">{t(app.locale, 'authIntro')}</p>
        <button type="button" className={`${primaryBtn} mt-5`} onClick={() => app.openAuth('signin')}>
          {t(app.locale, 'signIn')}
        </button>
      </section>
    )
  }

  const isPro = user?.plan === 'pro' && ['active', 'trialing', 'past_due'].includes(user.planStatus)
  const trialing = isPro && user?.planStatus === 'trialing'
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
    <div className="space-y-6">
      <header>
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-ember">{t(app.locale, 'account')}</p>
        <h1 className="display mt-2 text-4xl">{t(app.locale, 'profileTitle')}</h1>
      </header>

      <section className="notebook rounded-[2rem] px-5 py-6 sm:px-8">
        <h2 className="font-display text-2xl">{t(app.locale, 'profileMembership')}</h2>
        <dl className="mt-5 grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-line bg-card p-4">
            <dt className="text-sm text-muted">{t(app.locale, 'profileStatus')}</dt>
            <dd className="mt-1 font-semibold">
              {trialing ? t(app.locale, 'profileTrial') : isPro ? t(app.locale, 'profileMemberPro') : t(app.locale, 'profileMemberFree')}
            </dd>
          </div>
          {isPro ? (
            <div className="rounded-2xl border border-line bg-card p-4">
              <dt className="text-sm text-muted">{t(app.locale, trialing ? 'profileTrialEnds' : 'profileRenewal')}</dt>
              <dd className="mt-1 font-semibold">
                {user?.currentPeriodEnd ? new Date(user.currentPeriodEnd).toLocaleDateString(app.locale) : user?.planStatus ?? ''}
              </dd>
            </div>
          ) : null}
        </dl>
        {trialing ? <p className="mt-4 text-sm text-muted">{t(app.locale, 'profileTrialHint')}</p> : null}
        {isPro ? <p className="mt-4 text-sm text-muted">{t(app.locale, 'createProModelHint')}</p> : null}
        <p className="mt-4 text-sm text-muted">{t(app.locale, nativeBilling ? 'nativeBillingBody' : 'profileCancelHint')}</p>
        {nativeBilling ? (
          <p className="mt-3 text-sm text-muted">{t(app.locale, 'nativeBillingHint')}</p>
        ) : (
          <button type="button" className={`${primaryBtn} mt-4`} onClick={() => void manageBilling()} disabled={busy}>
            {isPro ? t(app.locale, 'profileManageBilling') : t(app.locale, 'profileUpgrade')}
          </button>
        )}
      </section>

      <section className="notebook rounded-[2rem] px-5 py-6 sm:px-8">
        <h2 className="font-display text-2xl">{t(app.locale, 'profileDetails')}</h2>
        <div className="mt-5 grid gap-4">
          <label className="block">
            <span className="text-sm font-semibold">{t(app.locale, 'profileEmail')}</span>
            <input className={`${fieldClass} mt-2`} type="email" value={email} onChange={(event) => setEmail(event.target.value)} />
          </label>
          <label className="block">
            <span className="text-sm font-semibold">{t(app.locale, 'profilePassword')}</span>
            <input className={`${fieldClass} mt-2`} type="password" value={password} onChange={(event) => setPassword(event.target.value)} />
            <span className="mt-1 block text-sm text-muted">{t(app.locale, 'profilePasswordOptional')}</span>
          </label>
          <label className="block">
            <span className="text-sm font-semibold">{t(app.locale, 'profileCurrentPassword')}</span>
            <input className={`${fieldClass} mt-2`} type="password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} />
          </label>
          {message ? <p className="text-sm font-semibold" role="status">{message}</p> : null}
          <button type="button" className={primaryBtn} onClick={() => void save()} disabled={busy || !email || !currentPassword}>
            {busy ? t(app.locale, 'authWorking') : t(app.locale, 'profileSave')}
          </button>
        </div>
      </section>

      <div className="flex flex-wrap gap-3">
        <button type="button" className={secondaryBtn} onClick={() => void app.signOutAccount()}>
          {t(app.locale, 'profileSignOut')}
        </button>
        <Link className={secondaryBtn} to="/legal/terms">{t(app.locale, 'terms')}</Link>
      </div>
    </div>
  )
}
