/**
 * Module overview: Sign-in and account-access modal. It coordinates the user-facing authentication flow and validation feedback.
 */

import { useEffect, useId, useState } from 'react'
import { confirmReset, deleteAccount, exportAccount, requestReset, signIn, signUp } from '../lib/accountApi'
import { t, type MessageKey } from '../i18n'
import { useApp, type AuthView } from '../state/AppState'
import { fieldClass, ghostBtn, primaryBtn, secondaryBtn } from './ui'

async function downloadExport(setError: (key: MessageKey) => void) {
  const data = await exportAccount()
  if (!data) {
    setError('exportFailed')
    return
  }
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'lumen-academy-export.json'
  link.click()
  URL.revokeObjectURL(url)
}

async function removeAccount(
  password: string,
  setBusy: (value: boolean) => void,
  setError: (key: MessageKey) => void,
  after: () => Promise<void>,
) {
  setBusy(true)
  const result = await deleteAccount(password)
  setBusy(false)
  if (!result.ok) {
    setError(result.error === 'invalid_credentials' ? 'authInvalid' : 'deleteFailed')
    return
  }
  await after()
}

function errorKey(error: string | undefined): MessageKey {
  if (error === 'invalid_credentials') return 'authInvalid'
  if (error === 'weak_password') return 'authWeak'
  if (error === 'email_taken' || error === 'signup_rejected') return 'authTaken'
  if (error === 'invalid_email') return 'authEmail'
  if (error === 'invalid_token') return 'resetInvalid'
  if (error === 'rate_limited') return 'errorRate'
  return 'authGeneric'
}

export function AuthModal() {
  const app = useApp()
  const titleId = useId()
  const [view, setView] = useState<AuthView>(app.authView)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [token, setToken] = useState(app.resetToken)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<MessageKey | null>(null)
  const [deletePassword, setDeletePassword] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)

  useEffect(() => {
    if (!app.authOpen) return
    setView(app.authView)
    setToken(app.resetToken)
    setError(null)
    setMessage(null)
    setBusy(false)
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') app.closeAuth()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = previous
      window.removeEventListener('keydown', onKey)
    }
  }, [app.authOpen, app.authView, app.resetToken, app])

  if (!app.authOpen) return null

  const submit = async () => {
    setBusy(true)
    setError(null)
    setMessage(null)
    try {
      if (view === 'signup' || view === 'signin') {
        const result = view === 'signup' ? await signUp(email, password) : await signIn(email, password)
        if (!result.data.ok || !result.data.user) {
          setError(errorKey(result.data.error))
          return
        }
        await app.adoptAccount(result.data.user)
        return
      }
      if (view === 'forgot') {
        const result = await requestReset(email)
        if (result.status === 429) {
          setError('errorRate')
          return
        }
        setMessage(t(app.locale, 'resetSent'))
        return
      }
      const result = await confirmReset(token, password)
      if (!result.data.ok || !result.data.user) {
        setError(errorKey(result.data.error))
        return
      }
      await app.adoptAccount(result.data.user)
      setMessage(t(app.locale, 'resetDone'))
    } catch {
      setError('authGeneric')
    } finally {
      setBusy(false)
    }
  }

  const title =
    view === 'signup' ? t(app.locale, 'createAccount') : view === 'forgot' ? t(app.locale, 'forgotPassword') : view === 'reset' ? t(app.locale, 'resetPassword') : view === 'account' ? t(app.locale, 'account') : t(app.locale, 'signIn')

  return (
    <div className="modal-scrim fixed z-50 flex items-end justify-center bg-black/55 sm:items-center" onClick={app.closeAuth}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="modal-panel w-full max-w-md overflow-auto rounded-[1.75rem] bg-card p-5 shadow-2xl sm:p-6"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id={titleId} className="font-display text-[clamp(1.7rem,1.3rem+1vw,2.1rem)] leading-none">
              {title}
            </h2>
            <p className="lede mt-2 text-muted">{t(app.locale, 'authIntro')}</p>
          </div>
          <button type="button" className={secondaryBtn} onClick={app.closeAuth}>
            {t(app.locale, 'close')}
          </button>
        </div>

        {view === 'account' ? (
          <div className="mt-5 space-y-3">
            <p className="text-base font-semibold">{app.session.email}</p>
            <p className="text-sm text-muted">
              {t(app.locale, 'accountPlan')}: {app.plan === 'pro' ? t(app.locale, 'proPlanLabel') : t(app.locale, 'freePlanLabel')}
            </p>
            <button type="button" className={`${secondaryBtn} btn-block`} onClick={() => void downloadExport(setError)}>
              {t(app.locale, 'exportData')}
            </button>
            <button type="button" className={`${primaryBtn} btn-block`} onClick={() => void app.signOutAccount()}>
              {t(app.locale, 'signOut')}
            </button>
            {confirmDelete ? (
              <div className="space-y-2 rounded-2xl border border-line p-3">
                <p className="text-sm text-muted">{t(app.locale, 'deleteAccountBody')}</p>
                <input
                  className={fieldClass}
                  type="password"
                  autoComplete="current-password"
                  value={deletePassword}
                  aria-label={t(app.locale, 'deletePassword')}
                  placeholder={t(app.locale, 'deletePassword')}
                  onChange={(event) => setDeletePassword(event.target.value)}
                />
                <button
                  type="button"
                  className={`${secondaryBtn} btn-block`}
                  disabled={busy || deletePassword.length < 8}
                  onClick={() =>
                    void removeAccount(deletePassword, setBusy, setError, async () => {
                      await app.signOutAccount()
                    })
                  }
                >
                  {t(app.locale, 'deleteConfirm')}
                </button>
              </div>
            ) : (
              <button type="button" className={`${ghostBtn} btn-block`} onClick={() => setConfirmDelete(true)}>
                {t(app.locale, 'deleteAccount')}
              </button>
            )}
          </div>
        ) : (
          <form
            className="mt-5 space-y-3"
            onSubmit={(event) => {
              event.preventDefault()
              void submit()
            }}
          >
            {view !== 'reset' ? (
              <label className="block text-sm font-semibold">
                {t(app.locale, 'emailLabel')}
                <input
                  className={`${fieldClass} mt-2`}
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </label>
            ) : (
              <label className="block text-sm font-semibold">
                {t(app.locale, 'resetPassword')}
                <input className={`${fieldClass} mt-2`} value={token} onChange={(event) => setToken(event.target.value)} required />
              </label>
            )}
            {view !== 'forgot' ? (
              <label className="block text-sm font-semibold">
                {view === 'reset' ? t(app.locale, 'newPasswordLabel') : t(app.locale, 'passwordLabel')}
                <input
                  className={`${fieldClass} mt-2`}
                  type="password"
                  autoComplete={view === 'signin' ? 'current-password' : 'new-password'}
                  required
                  minLength={8}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
                <span className="mt-1 block font-normal text-muted">{t(app.locale, 'passwordHint')}</span>
              </label>
            ) : null}
            {error ? (
              <p role="alert" className="banner banner-error">
                {t(app.locale, error)}
              </p>
            ) : null}
            {message ? (
              <p role="status" className="banner banner-ok">
                {message}
              </p>
            ) : null}
            <button type="submit" className={`${primaryBtn} btn-block`} disabled={busy}>
              {busy ? t(app.locale, 'authWorking') : title}
            </button>
            <div className="flex flex-col gap-1">
              {view === 'signin' ? (
                <>
                  <button type="button" className={ghostBtn} onClick={() => setView('signup')}>
                    {t(app.locale, 'needAccount')}
                  </button>
                  <button type="button" className={ghostBtn} onClick={() => setView('forgot')}>
                    {t(app.locale, 'forgotPassword')}
                  </button>
                </>
              ) : (
                <button type="button" className={ghostBtn} onClick={() => setView('signin')}>
                  {view === 'signup' ? t(app.locale, 'haveAccount') : t(app.locale, 'backToSignIn')}
                </button>
              )}
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
