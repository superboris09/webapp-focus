import { useRef } from 'react'
import { useI18n } from '../i18n'
import { acceptAttribute, type NoteTopic } from './notesModel'

type Props = {
  topicLabel: string
  topics: readonly NoteTopic[]
  selecting: boolean
  selectedCount: number
  onUpload: (files: File[]) => void
  onToggleSelect: () => void
  onDelete: () => void
  onMove: (topicId: string | null) => void
  onNeedSignIn: () => void
  signedIn: boolean
}

export default function NotesToolbar({
  topicLabel,
  topics,
  selecting,
  selectedCount,
  onUpload,
  onToggleSelect,
  onDelete,
  onMove,
  onNeedSignIn,
  signedIn,
}: Props) {
  const { t } = useI18n()
  const inputRef = useRef<HTMLInputElement>(null)

  const chooseFiles = () => {
    if (!signedIn) {
      onNeedSignIn()
      return
    }
    inputRef.current?.click()
  }

  return (
    <div className="notes-toolbar">
      <h1>{topicLabel}</h1>
      <div className="notes-toolbar-actions">
        <input
          ref={inputRef}
          className="notes-file-input"
          type="file"
          multiple
          accept={acceptAttribute()}
          aria-label={t('notes.uploadNotes')}
          onChange={(event) => {
            const files = event.target.files ? [...event.target.files] : []
            event.target.value = ''
            if (files.length > 0) onUpload(files)
          }}
        />
        <button type="button" className="button button-solid" onClick={chooseFiles}>
          {t('notes.upload')}
        </button>
        <button type="button" className="button" aria-pressed={selecting} onClick={onToggleSelect}>
          {selecting ? t('notes.cancel') : t('notes.select')}
        </button>
        <button
          type="button"
          className="button"
          onClick={onDelete}
          disabled={selectedCount === 0}
          aria-label={t('notes.deleteSelected')}
        >
          {t('notes.delete')}
        </button>
        <label className="notes-move">
          <span className="sr-only">{t('notes.moveSelected')}</span>
          <select
            value=""
            aria-label={t('notes.moveSelectedTo')}
            disabled={selectedCount === 0}
            onChange={(event) => {
              const value = event.target.value
              event.target.value = ''
              if (!value) return
              if (!signedIn) {
                onNeedSignIn()
                return
              }
              onMove(value === 'uncategorized' ? null : value)
            }}
          >
            <option value="">{t('notes.moveTo')}</option>
            <option value="uncategorized">{t('notes.uncategorized')}</option>
            {topics.map((topic) => (
              <option key={topic.id} value={topic.id}>
                {topic.name}
              </option>
            ))}
          </select>
        </label>
      </div>
    </div>
  )
}
