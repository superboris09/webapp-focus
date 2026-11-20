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
  return (
    <div className="transition-stack" aria-live="polite" aria-relevant="additions text" aria-atomic="true">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={reduced ? 'transition-toast transition-toast-still' : 'transition-toast'}
          data-mode={toast.mode}
          data-kind={toast.kind}
        >
          <p className="transition-kicker">{toast.mode === 'pause' ? 'Break' : 'Focus'}</p>
          <p className="transition-copy">{toast.message}</p>
          <div className="transition-actions">
            {toast.canExtend ? (
              <button type="button" className="button" onClick={() => onExtend(toast.id)}>
                +5 min
              </button>
            ) : null}
            <button type="button" className="button button-solid" onClick={() => onDismiss(toast.id)}>
              OK
            </button>
            <button type="button" className="button" onClick={onSettings}>
              Settings
            </button>
            <button type="button" className="transition-close" aria-label="Close heads-up" onClick={() => onDismiss(toast.id)}>
              <span aria-hidden="true">×</span>
            </button>
          </div>
        </div>
      ))}
    </div>
  )
}
