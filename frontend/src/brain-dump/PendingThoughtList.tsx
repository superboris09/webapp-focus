import { useI18n } from '../i18n'
import { capturedDuringSession } from './corner'
import type { BrainItem } from './model'

export default function PendingThoughtList({
  items,
  busyId,
  sessionStartedAt,
  onComplete,
  onDismiss,
}: {
  items: BrainItem[]
  busyId: string | null
  sessionStartedAt?: string
  onComplete: (item: BrainItem) => void
  onDismiss: (item: BrainItem) => void
}) {
  const { t } = useI18n()
  return (
    <ul className="brain-dump-popover-list">
      {items.map((item) => {
        const fromSession = Boolean(sessionStartedAt && capturedDuringSession(item, sessionStartedAt))
        return (
          <li key={item.id} className={fromSession ? 'is-this-session' : undefined}>
            {fromSession ? <p className="brain-dump-session-flag">{t('brainDump.reminderThisSession')}</p> : null}
            <p className="brain-dump-text">{item.text}</p>
            <div className="brain-dump-popover-actions">
              <button
                type="button"
                className="button"
                disabled={busyId === item.id}
                onClick={() => onComplete(item)}
              >
                {t('brainDump.cornerDone')}
              </button>
              <button
                type="button"
                className="button"
                disabled={busyId === item.id}
                onClick={() => onDismiss(item)}
              >
                {t('brainDump.discard')}
              </button>
            </div>
          </li>
        )
      })}
    </ul>
  )
}
