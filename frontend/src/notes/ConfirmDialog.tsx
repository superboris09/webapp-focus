import { useEffect, useRef } from 'react'
import { useI18n } from '../i18n'

type Props = {
  title: string
  body: string
  confirmLabel: string
  onConfirm: () => void
  onCancel: () => void
}

export default function ConfirmDialog({ title, body, confirmLabel, onConfirm, onCancel }: Props) {
  const { t } = useI18n()
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (!dialog.open) dialog.showModal()
    return () => {
      if (dialog.open) dialog.close()
    }
  }, [])

  return (
    <dialog
      ref={ref}
      className="notes-dialog"
      aria-labelledby="notes-confirm-title"
      onCancel={(event) => {
        event.preventDefault()
        onCancel()
      }}
    >
      <h2 id="notes-confirm-title">{title}</h2>
      <p>{body}</p>
      <div className="notes-dialog-actions">
        <button type="button" className="button" onClick={onCancel}>
          {t('notes.cancel')}
        </button>
        <button type="button" className="button button-solid" onClick={onConfirm}>
          {confirmLabel}
        </button>
      </div>
    </dialog>
  )
}
