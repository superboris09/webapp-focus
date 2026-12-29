import type { KeyboardEvent } from 'react'
import { useI18n } from '../i18n'
import {
  BRAIN_VIEWS,
  emptyCopy,
  itemsInBucket,
  storageLabel,
  viewLabel,
  type BrainItem,
  type Bucket,
  type Mode,
} from './model'
import ThoughtCard from './ThoughtCard'

export default function BrainDumpBoard({
  phase,
  mode,
  items,
  bucket,
  pending,
  editingId,
  editingText,
  confirmId,
  now,
  loadProblem,
  onTabKey,
  onBucket,
  onEditingTextChange,
  onStartEdit,
  onCancelEdit,
  onSaveEdit,
  onDone,
  onSort,
  onRequestDelete,
  onCancelDelete,
  onConfirmDelete,
}: {
  phase: 'loading' | 'ready'
  mode: Mode
  items: BrainItem[]
  bucket: Bucket
  pending: ReadonlySet<string>
  editingId: string | null
  editingText: string
  confirmId: string | null
  now: number
  loadProblem: string
  onTabKey: (event: KeyboardEvent<HTMLDivElement>) => void
  onBucket: (bucket: Bucket) => void
  onEditingTextChange: (text: string) => void
  onStartEdit: (item: BrainItem) => void
  onCancelEdit: () => void
  onSaveEdit: (id: string) => void
  onDone: (id: string, done: boolean) => void
  onSort: (id: string, nextBucket: Bucket) => void
  onRequestDelete: (id: string) => void
  onCancelDelete: () => void
  onConfirmDelete: (id: string) => void
}) {
  const { t } = useI18n()
  const visible = itemsInBucket(items, bucket)
  const empty = emptyCopy(bucket)

  if (phase === 'loading') {
    return <p role="status">{t('brainDump.loading')}</p>
  }

  return (
    <>
      <div className="brain-dump-tabs" role="tablist" aria-label={t('brainDump.kicker')} onKeyDown={onTabKey}>
        {BRAIN_VIEWS.map((view) => {
          const selected = view.id === bucket
          const count = itemsInBucket(items, view.id).length
          return (
            <button
              key={view.id}
              id={`brain-tab-${view.id}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls="brain-dump-panel"
              tabIndex={selected ? 0 : -1}
              onClick={() => onBucket(view.id)}
            >
              {viewLabel(view.id)}
              <span className="brain-dump-count">{count}</span>
            </button>
          )
        })}
      </div>
      <div className="brain-dump-panel" role="tabpanel" id="brain-dump-panel" aria-labelledby={`brain-tab-${bucket}`}>
        {bucket === 'note' ? (
          <p className="brain-dump-view-note">
            {mode === 'student' ? t('brainDump.notesOnAccount') : t('brainDump.notesOnDevice')}
          </p>
        ) : null}
        {visible.length === 0 && !loadProblem && mode !== 'offline' ? (
          <div className="brain-dump-empty">
            <h2>{empty.title}</h2>
            <p>{empty.detail}</p>
          </div>
        ) : visible.length === 0 && !loadProblem ? (
          <div className="brain-dump-empty">
            <h2>{t('brainDump.inboxClosed')}</h2>
            <p>{storageLabel('offline')}</p>
          </div>
        ) : visible.length > 0 ? (
          <ul className="brain-dump-list">
            {visible.map((item) => (
              <li key={item.id}>
                <ThoughtCard
                  item={item}
                  mode={mode}
                  now={now}
                  busy={pending.has(item.id)}
                  editing={editingId === item.id}
                  editingText={editingText}
                  confirmingDelete={confirmId === item.id}
                  onEditingTextChange={onEditingTextChange}
                  onStartEdit={() => onStartEdit(item)}
                  onCancelEdit={onCancelEdit}
                  onSaveEdit={() => onSaveEdit(item.id)}
                  onDone={(done) => onDone(item.id, done)}
                  onSort={(nextBucket) => onSort(item.id, nextBucket)}
                  onRequestDelete={() => onRequestDelete(item.id)}
                  onCancelDelete={onCancelDelete}
                  onConfirmDelete={() => onConfirmDelete(item.id)}
                />
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </>
  )
}
