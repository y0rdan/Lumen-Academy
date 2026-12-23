import { useEffect, useState } from 'react'
import { t } from '../i18n'
import { openPortal, startCheckout } from '../lib/accountApi'
import { DEFAULT_PRICE_ID, priceCards, type PriceId } from '../lib/pricing'
import { useApp } from '../state/AppState'
import { CheckIcon, primaryBtn, secondaryBtn } from './ui'
import { cx } from '../lib/cx'

const features = ['proFeature1', 'proFeature2', 'proFeature3', 'proFeature4'] as const

export function UpgradeModal() {
  const { upgradeOpen, upgradePrice, closeUpgrade, locale, plan, setPlan, previewProToggle, session, openAuth, billingEnabled } = useApp()
  const [selected, setSelected] = useState<PriceId>(upgradePrice || DEFAULT_PRICE_ID)
  const [note, setNote] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!upgradeOpen) return
    setSelected(upgradePrice || DEFAULT_PRICE_ID)
    setNote(null)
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
  }, [upgradeOpen, upgradePrice, closeUpgrade])

  if (!upgradeOpen) return null

  const checkout = async () => {
    if (session.mode !== 'account') {
      closeUpgrade()
      openAuth('signin')
      return
    }
    setBusy(true)
    if (plan === 'pro' && billingEnabled) {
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
      window.location.assign(result.url)
      return
    }
    if (result.error === 'unauthorized') {
      closeUpgrade()
      openAuth('signin')
      return
    }
    setNote(t(locale, result.error === 'price_unavailable' ? 'priceUnavailable' : 'billingDisabled'))
  }

  return (
    <div className="modal-scrim fixed inset-0 z-50 flex items-end justify-center bg-ink/45 sm:items-center" onClick={closeUpgrade}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="upgrade-title"
        className="max-h-[92vh] w-full max-w-lg overflow-auto rounded-[1.75rem] bg-card p-6 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p id="upgrade-title" className="text-xs font-semibold uppercase tracking-[0.16em] text-ember">
              {t(locale, 'modalTitle')}
            </p>
            <p className="mt-2 text-sm leading-relaxed text-muted">{t(locale, 'modalBody')}</p>
          </div>
          <button type="button" className={secondaryBtn} onClick={closeUpgrade}>
            {t(locale, 'close')}
          </button>
        </div>
        <div className="mt-4 space-y-2" role="listbox" aria-label={t(locale, 'pricingTitle')}>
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
                  'w-full rounded-2xl border px-4 py-3 text-left',
                  item.highlight ? 'border-ember bg-rose/50' : 'border-line bg-paper/40',
                  active && 'ring-2 ring-ember',
                )}
                onClick={() => setSelected(item.id)}
              >
                <span className="flex items-baseline justify-between gap-3">
                  <span className="font-semibold">
                    {item.name}
                    {item.badge ? (
                      <span className="ml-2 rounded-full bg-ink px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-gold">
                        {item.badge}
                      </span>
                    ) : null}
                  </span>
                  <span className="font-display text-2xl leading-none">
                    {item.amount}
                    <span className="ml-1 font-sans text-sm text-muted">{item.cadence}</span>
                  </span>
                </span>
                <span className="mt-1 block text-sm text-muted">{item.note === item.cadence ? item.detail : item.note}</span>
              </button>
            )
          })}
        </div>
        <ul className="mt-4 space-y-2 text-sm">
          {features.map((key) => (
            <li key={key} className="flex gap-2">
              <CheckIcon />
              <span>{t(locale, key)}</span>
            </li>
          ))}
        </ul>
        <div className="mt-6 grid gap-2">
          <button type="button" className={`${primaryBtn} btn-block`} onClick={() => void checkout()} disabled={busy}>
            {busy ? t(locale, 'checkoutWorking') : plan === 'pro' && session.mode === 'account' ? t(locale, 'manageBilling') : t(locale, 'checkout')}
          </button>
          {previewProToggle && session.mode !== 'account' ? (
            plan === 'pro' ? (
              <button type="button" className={`${secondaryBtn} btn-block`} onClick={() => setPlan('free')}>
                {t(locale, 'returnToFree')}
              </button>
            ) : (
              <button type="button" className={`${secondaryBtn} btn-block`} onClick={() => setPlan('pro')}>
                {t(locale, 'previewPro')}
              </button>
            )
          ) : null}
        </div>
        <p className="mt-3 text-sm leading-relaxed text-muted" role="status">
          {note ?? t(locale, 'finePrint')}
        </p>
      </div>
    </div>
  )
}
