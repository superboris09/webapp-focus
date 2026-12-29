import { useId } from 'react'
import { useI18n } from '../i18n'
import BrainDumpPopover from './BrainDumpPopover'
import BrainDumpReminder from './BrainDumpReminder'
import { useBrainDumpCorner } from './useBrainDumpCorner'
import './brainDump.css'

export default function BrainDumpCorner() {
  const { t } = useI18n()
  const titleId = useId()
  const reminderTitleId = useId()
  const corner = useBrainDumpCorner()

  if (!corner.visible && !corner.reminderOpen) return null

  return (
    <>
      {corner.visible ? (
        <div className="brain-dump-corner" data-testid="brain-dump-corner">
          {corner.open ? (
            <BrainDumpPopover
              titleId={titleId}
              text={corner.text}
              error={corner.error}
              status={corner.status}
              saving={corner.saving}
              pending={corner.pending}
              busyId={corner.busyId}
              inputRef={corner.inputRef}
              onText={corner.setText}
              onAdd={(typed) => void corner.onAdd(typed)}
              onClose={() => corner.setOpen(false)}
              onComplete={(item) => void corner.onComplete(item)}
              onDismiss={(item) => void corner.onDismiss(item)}
            />
          ) : null}
          <button
            type="button"
            className="brain-dump-fab"
            data-testid="brain-dump-fab"
            aria-expanded={corner.open}
            aria-label={
              corner.pending.length > 0
                ? t('brainDump.cornerOpenWaiting', { count: corner.pending.length })
                : t('brainDump.cornerOpen')
            }
            title={t('brainDump.cornerOpen')}
            onClick={corner.toggleOpen}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path
                d="M5 6.5A2.5 2.5 0 0 1 7.5 4h9A2.5 2.5 0 0 1 19 6.5v6A2.5 2.5 0 0 1 16.5 15H11l-4 3.2V15H7.5A2.5 2.5 0 0 1 5 12.5z"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinejoin="round"
              />
            </svg>
            {corner.pending.length > 0 ? (
              <span className="brain-dump-fab-badge" aria-hidden="true">
                {corner.pending.length > 9 ? '9+' : corner.pending.length}
              </span>
            ) : null}
          </button>
        </div>
      ) : null}
      {corner.reminderOpen ? (
        <BrainDumpReminder
          titleId={reminderTitleId}
          error={corner.error}
          pending={corner.pending}
          busyId={corner.busyId}
          sessionStartedAt={corner.startedAt}
          onClose={corner.closeReminder}
          onComplete={(item) => void corner.onComplete(item)}
          onDismiss={(item) => void corner.onDismiss(item)}
        />
      ) : null}
    </>
  )
}
