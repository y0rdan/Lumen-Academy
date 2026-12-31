/**
 * Module overview: Motion preference control. It lets users enable or reduce interface motion and connects the preference to the application's motion utilities.
 */

import { t } from '../i18n'
import { cx } from '../lib/cx'
import { useMotionState } from '../lib/useMotion'
import { useApp } from '../state/AppState'

export function MotionToggle({ compact = false }: { compact?: boolean }) {
  const app = useApp()
  const motion = useMotionState()
  if (!motion.masterEnabled) return null

  const enabled = motion.userEnabled
  return (
    <button
      type="button"
      className={cx('btn btn-secondary w-full', compact && 'btn-compact px-2')}
      aria-pressed={enabled}
      data-testid="motion-toggle"
      title={t(app.locale, 'animationsToggle')}
      onClick={() => motion.setUserEnabled(!enabled)}
    >
      {compact ? (
        <>
          <span aria-hidden="true">{t(app.locale, enabled ? 'animationsCompactOn' : 'animationsCompactOff')}</span>
          <span className="sr-only">
            {t(app.locale, 'animationsLabel')}: {t(app.locale, enabled ? 'animationsOn' : 'animationsOff')}
          </span>
        </>
      ) : (
        <span>
          {t(app.locale, 'animationsLabel')}: {t(app.locale, enabled ? 'animationsOn' : 'animationsOff')}
        </span>
      )}
    </button>
  )
}
