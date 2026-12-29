import { Link } from 'react-router-dom'
import { mapUserFacingMessage, useI18n } from '../i18n'
import type { BrainItem } from './model'
import PendingThoughtList from './PendingThoughtList'

export default function BrainDumpReminder({
  titleId,
  error,
  pending,
  busyId,
  sessionStartedAt,
  onClose,
  onComplete,
  onDismiss,
}: {
  titleId: string
  error: string
  pending: BrainItem[]
  busyId: string | null
  sessionStartedAt: string
  onClose: () => void
  onComplete: (item: BrainItem) => void
  onDismiss: (item: BrainItem) => void
}) {
  const { t } = useI18n()
  return (
    <div className="brain-dump-overlay brain-dump-reminder-overlay" data-testid="brain-dump-reminder">
      <div
        className="brain-dump-dialog brain-dump-reminder"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <h2 id={titleId}>{t('brainDump.reminderTitle')}</h2>
        <p>{t('brainDump.reminderLead')}</p>
        {error ? (
          <p className="brain-dump-alert" role="alert">
            {mapUserFacingMessage(error)}
          </p>
        ) : null}
        <PendingThoughtList
          items={pending}
          busyId={busyId}
          sessionStartedAt={sessionStartedAt}
          onComplete={onComplete}
          onDismiss={onDismiss}
        />
        <div className="brain-dump-dialog-actions">
          <button type="button" className="button button-solid" onClick={onClose}>
            {t('brainDump.reminderKeep')}
          </button>
          <button type="button" className="button" onClick={onClose}>
            {t('brainDump.close')}
          </button>
          <Link className="text-link" to="/brain-dump" onClick={onClose}>
            {t('brainDump.cornerOpenPage')}
          </Link>
        </div>
      </div>
    </div>
  )
}
