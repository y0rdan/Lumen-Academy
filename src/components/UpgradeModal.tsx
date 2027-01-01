/**
 * Module overview: Subscription upgrade modal. It presents plan options and connects user actions to the checkout or upgrade flow.
 */

import { useEffect, useState } from 'react'
import { t } from '../i18n'
import { fetchMe, openPortal, startCheckout } from '../lib/accountApi'
import { isNativeApp } from '../lib/native'
import { DEFAULT_PRICE_ID, priceCards, type PriceId } from '../lib/pricing'
import { useApp } from '../state/AppState'
import { CheckIcon, primaryBtn, secondaryBtn } from './ui'
import { cx } from '../lib/cx'

const features = ['proFeature1', 'proFeature2', 'proFeature3', 'proFeature4', 'proFeature5'] as const

function checkoutErrorKey(error: 'billing_disabled' | 'unauthorized' | 'price_unavailable' | 'retry' | 'failed') {
  if (error === 'price_unavailable') return 'priceUnavailable' as const
  if (error === 'retry' || error === 'failed') return 'checkoutRetry' as const
  return 'billingDisabled' as const
}

export function UpgradeModal() {
  const {
    upgradeOpen,
    upgradePrice,
    closeUpgrade,
    locale,
    plan,
    session,
    openAuth,
    checkoutIntent,
    checkoutResuming,
    upgradeCheckoutError,
    rememberCheckoutIntent,
    clearCheckoutIntent,
  } = useApp()
  const [selected, setSelected] = useState<PriceId>(upgradePrice || DEFAULT_PRICE_ID)
  const [note, setNote] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const checkoutBusy = busy || checkoutResuming
  const [trialEligible, setTrialEligible] = useState(true)

  useEffect(() => {
    if (!upgradeOpen) return
    setSelected(upgradePrice || checkoutIntent || DEFAULT_PRICE_ID)
    setNote(null)
    setTrialEligible(true)
    if (session.mode === 'account') {
      void fetchMe().then((account) => {
        if (account && account.trialEligible === false) setTrialEligible(false)
      })
    }
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeUpgrade()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = previous
      window.removeEventListener('keydown', onKey)
    }
  }, [upgradeOpen, upgradePrice, checkoutIntent, closeUpgrade, session.mode])

  if (!upgradeOpen) return null

  const nativeBilling = isNativeApp()
  const visibleError = note ?? (upgradeCheckoutError ? t(locale, upgradeCheckoutError) : null)

  const checkout = async () => {
    if (nativeBilling) return
    if (session.mode !== 'account') {
      rememberCheckoutIntent(selected)
      closeUpgrade()
      openAuth('signin')
      return
    }
    setBusy(true)
    setNote(null)
    if (plan === 'pro' && session.mode === 'account') {
      const portal = await openPortal()
      setBusy(false)
      if (portal.ok) {
        window.location.assign(portal.url)
        return
      }
      setNote(t(locale, portal.error === 'billing_disabled' ? 'billingDisabled' : 'authGeneric'))
      return
    }
    const result = await startCheckout(selected)
    setBusy(false)
    if (result.ok) {
      clearCheckoutIntent()
      window.location.assign(result.url)
      return
    }
    if (result.error === 'unauthorized') {
      rememberCheckoutIntent(selected)
      closeUpgrade()
      openAuth('signin')
      return
    }
    setNote(t(locale, checkoutErrorKey(result.error)))
  }

  return (
    <div className="modal-scrim fixed z-50 flex items-end justify-center bg-black/55 sm:items-center" onClick={closeUpgrade}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="upgrade-title"
        className="modal-panel w-full max-w-md overflow-auto rounded-[1.75rem] bg-card p-4 shadow-2xl sm:p-5"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p id="upgrade-title" className="text-xs font-semibold uppercase tracking-[0.16em] text-ember">
              {t(locale, 'modalTitle')}
            </p>
            <p className="mt-2 text-sm leading-relaxed text-muted">{t(locale, nativeBilling ? 'nativeBillingBody' : 'modalBody')}</p>
          </div>
          <button type="button" className={secondaryBtn} onClick={closeUpgrade}>
            {t(locale, 'close')}
          </button>
        </div>
        {nativeBilling ? null : <div className="motion-stagger mt-4 space-y-2" role="listbox" aria-label={t(locale, 'pricingTitle')}>
          {priceCards(locale).map((item) => {
            const active = selected === item.id
            return (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={active}
                data-testid={`modal-price-${item.id}`}
                className={cx(
                  'pick-card w-full rounded-2xl border px-3 py-2.5 text-left',
                  item.highlight ? 'border-ember bg-rose/50' : 'border-line bg-paper/40',
                  active && 'ring-2 ring-ember',
                )}
                onClick={() => setSelected(item.id)}
              >
                <span className="flex items-baseline justify-between gap-3">
                  <span className="font-semibold">
                    {item.name}
                    {item.badge ? (
                      <span className="ml-2 rounded-full bg-gold px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#221e18]">
                        {item.badge}
                      </span>
                    ) : null}
                  </span>
                  <span className="font-display text-xl leading-none">
                    {item.amount}
                    <span className="ml-1 font-sans text-sm text-muted">{item.cadence}</span>
                  </span>
                </span>
                <span className="mt-1 block text-sm text-muted">{item.note === item.cadence ? item.detail : item.note}</span>
                {trialEligible ? <span className="mt-1 block text-sm font-semibold text-ember">{item.trial}</span> : null}
              </button>
            )
          })}
        </div>}
        <ul className="mt-3 space-y-1.5 text-sm">
          {features.map((key) => (
            <li key={key} className="flex gap-2">
              <CheckIcon />
              <span>{t(locale, key)}</span>
            </li>
          ))}
        </ul>
        {nativeBilling ? (
          <p className="mt-4 text-sm leading-relaxed text-muted">{t(locale, 'nativeBillingHint')}</p>
        ) : (
          <div className="mt-4 grid gap-2">
            <button
              type="button"
              className={`${primaryBtn} btn-block`}
              data-testid="upgrade-checkout"
              onClick={() => void checkout()}
              disabled={checkoutBusy}
            >
              {checkoutBusy
                ? t(locale, 'checkoutWorking')
                : plan === 'pro' && session.mode === 'account'
                  ? t(locale, 'manageBilling')
                  : trialEligible
                    ? t(locale, 'checkoutTrial')
                    : t(locale, 'checkout')}
            </button>
          </div>
        )}
        {visibleError ? (
          <p className="banner banner-error mt-3" role="alert" data-testid="upgrade-checkout-error">
            {visibleError}
          </p>
        ) : (
          <p className="mt-3 text-sm leading-relaxed text-muted" role="status">
            {nativeBilling ? t(locale, 'nativeBillingTitle') : t(locale, 'finePrint')}
          </p>
        )}
      </div>
    </div>
  )
}
