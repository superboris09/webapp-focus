import type { FormEvent, RefObject } from 'react'
import { Link } from 'react-router-dom'
import { mapUserFacingMessage, useI18n } from '../i18n'
import type { BrainItem } from './model'
import PendingThoughtList from './PendingThoughtList'

export default function BrainDumpPopover({
  titleId,
  text,
  error,
  status,
  saving,
  pending,
  busyId,
  inputRef,
  onText,
  onAdd,
  onClose,
  onComplete,
  onDismiss,
}: {
  titleId: string
  text: string
  error: string
  status: string
  saving: boolean
  pending: BrainItem[]
  busyId: string | null
  inputRef: RefObject<HTMLInputElement | null>
  onText: (value: string) => void
  onAdd: (typed: string) => void
  onClose: () => void
  onComplete: (item: BrainItem) => void
  onDismiss: (item: BrainItem) => void
}) {
  const { t } = useI18n()
  return (
    <section
      className="brain-dump-popover"
      role="dialog"
      aria-modal="false"
      aria-labelledby={titleId}
      data-testid="brain-dump-popover"
    >
      <div className="brain-dump-popover-head">
        <h2 id={titleId}>{t('brainDump.cornerTitle')}</h2>
        <button type="button" className="button" onClick={onClose}>
          {t('brainDump.close')}
        </button>
      </div>
      <form
        className="brain-dump-popover-form"
        onSubmit={(event: FormEvent<HTMLFormElement>) => {
          event.preventDefault()
          onAdd(text)
        }}
      >
        <label className="sr-only" htmlFor="brain-dump-corner-input">
          {t('brainDump.cornerInputLabel')}
        </label>
        <input
          id="brain-dump-corner-input"
          ref={inputRef}
          value={text}
          placeholder={t('brainDump.cornerPlaceholder')}
          autoComplete="off"
          onChange={(event) => onText(event.target.value)}
        />
        <button type="submit" className="button button-solid" disabled={saving}>
          {t('brainDump.cornerAdd')}
        </button>
      </form>
      {error ? (
        <p className="brain-dump-alert" role="alert">
          {mapUserFacingMessage(error)}
        </p>
      ) : null}
      {status ? (
        <p className="brain-dump-note" role="status">
          {status}
        </p>
      ) : null}
      {pending.length === 0 ? (
        <p className="brain-dump-popover-empty">{t('brainDump.cornerEmpty')}</p>
      ) : (
        <PendingThoughtList
          items={pending}
          busyId={busyId}
          onComplete={onComplete}
          onDismiss={onDismiss}
        />
      )}
      <Link className="text-link" to="/brain-dump" onClick={onClose}>
        {t('brainDump.cornerOpenPage')}
      </Link>
    </section>
  )
}
