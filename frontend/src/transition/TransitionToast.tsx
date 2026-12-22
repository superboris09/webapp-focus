import { useI18n } from '../i18n'
import type { Toast } from './toasts'

/**
 * The heads-up sits in a polite live region that is mounted before any note arrives.
 * It does not take keyboard focus. The person can leave it, press OK, or press Esc.
 */
export function TransitionToastRegion({
  toasts,
  reduced,
  onDismiss,
  onExtend,
  onSettings,
}: {
  toasts: readonly Toast[]
  reduced: boolean
  onDismiss: (id: string) => void
  onExtend: (id: string) => void
  onSettings: () => void
}) {
  const { t } = useI18n()
  return (
    <div className="transition-stack" aria-live="polite" aria-relevant="additions text" aria-atomic="true">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={reduced ? 'transition-toast transition-toast-still' : 'transition-toast'}
          data-mode={toast.mode}
          data-kind={toast.kind}
        >
          <p className="transition-kicker">{toast.mode === 'pause' ? t('transition.break') : t('transition.focus')}</p>
          <p className="transition-copy">{toast.message}</p>
          <div className="transition-actions">
            {toast.canExtend ? (
              <button type="button" className="button" onClick={() => onExtend(toast.id)}>
                {t('transition.extend')}
              </button>
            ) : null}
            <button type="button" className="button button-solid" onClick={() => onDismiss(toast.id)}>
              {t('transition.ok')}
            </button>
            <button type="button" className="button" onClick={onSettings}>
              {t('transition.settings')}
            </button>
            <button type="button" className="transition-close" aria-label={t('transition.close')} onClick={() => onDismiss(toast.id)}>
              <span aria-hidden="true">×</span>
            </button>
          </div>
        </div>
      ))}
    </div>
  )
}
