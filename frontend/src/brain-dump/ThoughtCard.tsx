import { Link } from 'react-router-dom'

import { useI18n } from '../i18n'
import { relativeTime, type BrainItem, type Bucket, type Mode } from './model'

type ThoughtCardProps = {
  item: BrainItem
  mode: Mode
  now: number
  busy: boolean
  editing: boolean
  editingText: string
  confirmingDelete: boolean
  onEditingTextChange: (text: string) => void
  onStartEdit: () => void
  onCancelEdit: () => void
  onSaveEdit: () => void
  onDone: (done: boolean) => void
  onSort: (bucket: Bucket) => void
  onRequestDelete: () => void
  onCancelDelete: () => void
  onConfirmDelete: () => void
}

export default function ThoughtCard({
  item,
  mode,
  now,
  busy,
  editing,
  editingText,
  confirmingDelete,
  onEditingTextChange,
  onStartEdit,
  onCancelEdit,
  onSaveEdit,
  onDone,
  onSort,
  onRequestDelete,
  onCancelDelete,
  onConfirmDelete,
}: ThoughtCardProps) {
  const { t } = useI18n()

  return (
    <article className="brain-dump-card" aria-busy={busy || undefined}>
      {editing ? (
        <form
          className="brain-dump-edit"
          onSubmit={(event) => {
            event.preventDefault()
            onSaveEdit()
          }}
        >
          <label htmlFor={`edit-${item.id}`}>{t('brainDump.editThought')}</label>
          <textarea
            id={`edit-${item.id}`}
            rows={3}
            value={editingText}
            autoFocus
            onChange={(event) => onEditingTextChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault()
                onCancelEdit()
              }
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault()
                onSaveEdit()
              }
            }}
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
        <div className={item.bucket === 'task' ? 'brain-dump-thought is-task' : 'brain-dump-thought'}>
          {item.bucket === 'task' ? (
            <label className="brain-dump-check">
              <input
                type="checkbox"
                checked={item.done}
                onChange={(event) => onDone(event.target.checked)}
              />
              <span className="sr-only">
                {item.done
                  ? t('brainDump.markNotDone', { text: item.text })
                  : t('brainDump.markDone', { text: item.text })}
              </span>
            </label>
          ) : null}
          <div>
            <p className={item.done ? 'brain-dump-text is-done' : 'brain-dump-text'}>{item.text}</p>
            <p className="brain-dump-time">
              <time dateTime={item.createdAt}>{relativeTime(item.createdAt, now)}</time>
            </p>
          </div>
        </div>
      )}

      {editing ? null : confirmingDelete ? (
        <div className="brain-dump-actions" role="group" aria-label={t('brainDump.deleteForeverAsk')}>
          <button type="button" className="button button-solid" onClick={onConfirmDelete}>
            {t('brainDump.deleteForever')}
          </button>
          <button type="button" className="button" onClick={onCancelDelete}>
            {t('brainDump.cancel')}
          </button>
        </div>
      ) : (
        <div className="brain-dump-actions">
          {item.bucket !== 'task' ? (
            <button type="button" className="button" onClick={() => onSort('task')}>
              {t('brainDump.makeTask')}
            </button>
          ) : (
            <button type="button" className="button" onClick={() => onSort('inbox')}>
              {t('brainDump.moveInbox')}
            </button>
          )}
          {item.bucket !== 'note' ? (
            <button type="button" className="button" onClick={() => onSort('note')}>
              {t('brainDump.saveAsNote')}
            </button>
          ) : null}
          {item.noteDocumentId && mode === 'student' ? (
            <Link className="text-link" to={`/notes/d/${item.noteDocumentId}`}>
              {t('brainDump.openInNotes')}
            </Link>
          ) : null}
          {item.bucket === 'discarded' ? (
            <button
              type="button"
              className="button"
              onClick={() => onSort(item.discardedFrom ?? 'inbox')}
            >
              {t('brainDump.restore')}
            </button>
          ) : (
            <button type="button" className="button" onClick={() => onSort('discarded')}>
              {t('brainDump.discard')}
            </button>
          )}
          <button type="button" className="button" onClick={onStartEdit}>
            {t('brainDump.edit')}
          </button>
          {item.bucket === 'discarded' ? (
            <button type="button" className="button" onClick={onRequestDelete}>
              {t('brainDump.deleteForever')}
            </button>
          ) : null}
        </div>
      )}
    </article>
  )
}
