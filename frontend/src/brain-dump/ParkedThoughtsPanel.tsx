import { useI18n } from '../i18n'
import type { ParkedRow } from './actions'

type ParkedThoughtsPanelProps = {
  choiceCount: number
  rows: ParkedRow[]
  editId: string | null
  editText: string
  onEditTextChange: (text: string) => void
  onStartEdit: (id: string, text: string) => void
  onCancelEdit: () => void
  onSaveEdit: (id: string) => void
  onRetry: (id: string) => void
  onDiscard: (id: string) => void
}

export default function ParkedThoughtsPanel({
  choiceCount,
  rows,
  editId,
  editText,
  onEditTextChange,
  onStartEdit,
  onCancelEdit,
  onSaveEdit,
  onRetry,
  onDiscard,
}: ParkedThoughtsPanelProps) {
  const { t } = useI18n()
  if (choiceCount <= 0) return null

  return (
    <div className="brain-dump-note">
      <p>{t('brainDump.thoughtsNeedChoice', { count: choiceCount })}</p>
      <ul className="brain-dump-list">
        {rows.map((row) => (
          <li key={row.id}>
            <article className="brain-dump-card">
              {editId === row.id ? (
                <form
                  className="brain-dump-edit"
                  onSubmit={(event) => {
                    event.preventDefault()
                    onSaveEdit(row.id)
                  }}
                >
                  <label htmlFor={`park-edit-${row.id}`}>{t('brainDump.editThought')}</label>
                  <textarea
                    id={`park-edit-${row.id}`}
                    rows={3}
                    value={editText}
                    autoFocus
                    onChange={(event) => onEditTextChange(event.target.value)}
                  />
                  <div className="brain-dump-edit-actions">
                    <button type="submit" className="button button-solid">
                      {t('brainDump.save')}
                    </button>
                    <button type="button" className="button" onClick={onCancelEdit}>
                      {t('brainDump.cancel')}
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  {row.accountText !== null ? (
                    <p className="brain-dump-text">{t('brainDump.onAccount', { text: row.accountText })}</p>
                  ) : null}
                  <p className="brain-dump-text">
                    {row.accountText !== null ? t('brainDump.onDevice', { text: row.deviceText }) : row.deviceText}
                  </p>
                  <div className="brain-dump-actions">
                    {row.canRetry ? (
                      <button type="button" className="button" onClick={() => onRetry(row.id)}>
                        {t('brainDump.retry')}
                      </button>
                    ) : null}
                    {row.canRetry ? (
                      <button
                        type="button"
                        className="button"
                        onClick={() => onStartEdit(row.id, row.deviceText)}
                      >
                        {t('brainDump.edit')}
                      </button>
                    ) : null}
                    <button type="button" className="button" onClick={() => onDiscard(row.id)}>
                      {t('brainDump.discard')}
                    </button>
                  </div>
                </>
              )}
            </article>
          </li>
        ))}
      </ul>
    </div>
  )
}
