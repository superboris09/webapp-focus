import { useState } from 'react'
import { motion } from 'framer-motion'
import { mapUserFacingMessage, useI18n } from '../i18n'
import ConfirmDialog from './ConfirmDialog'
import { dragHasFiles, dragHasNotes, readDragIds } from './noteDrag'
import { deleteTopicCopy, topicNameError, type NoteTopic, type TopicFilter } from './notesModel'
import StudyLinkPicker from '../study-link/StudyLinkPicker'
import type { StudyLinkValue } from '../study-link/options'

type Props = {
  collapsed: boolean
  wide: boolean
  reduced: boolean
  topics: readonly NoteTopic[]
  filter: TopicFilter
  onToggle: () => void
  onFilter: (filter: TopicFilter) => void
  onCreate: (name: string) => void
  onRename: (id: string, name: string) => void
  onDelete: (topic: NoteTopic) => void
  onDropDocuments: (topicId: string | null, ids: string[]) => void
  onDropFiles: (topicId: string | null, files: File[]) => void
  signedIn: boolean
  onNeedSignIn: () => void
  onLinkTopic?: (id: string, link: StudyLinkValue) => void
}

export default function TopicSidebar({
  collapsed,
  wide,
  reduced,
  topics,
  filter,
  onToggle,
  onFilter,
  onCreate,
  onRename,
  onDelete,
  onDropDocuments,
  onDropFiles,
  signedIn,
  onNeedSignIn,
  onLinkTopic,
}: Props) {
  const { t } = useI18n()
  const [draft, setDraft] = useState('')
  const [draftError, setDraftError] = useState<string | null>(null)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [pendingDelete, setPendingDelete] = useState<NoteTopic | null>(null)
  const [dropTarget, setDropTarget] = useState<string | null>(null)

  const guard = () => {
    if (signedIn) return true
    onNeedSignIn()
    return false
  }

  const submitCreate = () => {
    if (!guard()) return
    const error = topicNameError(draft)
    setDraftError(error)
    if (error) return
    onCreate(draft.trim())
    setDraft('')
  }

  const submitRename = (topic: NoteTopic) => {
    if (!guard()) return
    const error = topicNameError(renameValue)
    if (error) return
    if (renameValue.trim() !== topic.name) onRename(topic.id, renameValue.trim())
    setRenaming(null)
  }

  const onDragOver = (event: React.DragEvent, key: string) => {
    if (!dragHasNotes(event.dataTransfer) && !dragHasFiles(event.dataTransfer)) return
    event.preventDefault()
    event.stopPropagation()
    setDropTarget(key)
  }

  const onDrop = (event: React.DragEvent, topicId: string | null) => {
    event.preventDefault()
    event.stopPropagation()
    setDropTarget(null)
    if (dragHasFiles(event.dataTransfer)) {
      onDropFiles(topicId, [...event.dataTransfer.files])
      return
    }
    const ids = readDragIds(event.dataTransfer)
    if (ids.length > 0) onDropDocuments(topicId, ids)
  }

  return (
    <motion.aside
      className={collapsed ? 'notes-sidebar is-collapsed' : 'notes-sidebar'}
      aria-label={t('notes.topics')}
      initial={false}
      animate={wide ? { width: collapsed ? 76 : 268 } : { width: '100%' }}
      transition={reduced || !wide ? { duration: 0 } : { type: 'spring', stiffness: 340, damping: 36 }}
    >
      <button
        type="button"
        className="notes-sidebar-toggle"
        aria-expanded={!collapsed}
        aria-controls="notes-topic-list"
        onClick={onToggle}
      >
        {collapsed ? t('notes.show') : t('notes.hide')}
      </button>
      {collapsed ? null : (
        <div id="notes-topic-list">
          <ul className="topic-list" role="list">
            <li>
              <button
                type="button"
                className={filter === 'all' ? 'topic-row is-current' : 'topic-row'}
                aria-current={filter === 'all' ? 'page' : undefined}
                onClick={() => onFilter('all')}
              >
                <span>{t('notes.allNotes')}</span>
              </button>
            </li>
            <TopicDrop
              label={t('notes.uncategorized')}
              current={filter === 'uncategorized'}
              active={dropTarget === 'uncategorized'}
              onOpen={() => onFilter('uncategorized')}
              onDragOver={(event) => onDragOver(event, 'uncategorized')}
              onDragLeave={() => setDropTarget(null)}
              onDrop={(event) => onDrop(event, null)}
            />
            {topics.map((topic) => (
              <li key={topic.id}>
                {renaming === topic.id ? (
                  <form
                    className="topic-rename"
                    onSubmit={(event) => {
                      event.preventDefault()
                      submitRename(topic)
                    }}
                  >
                    <label className="sr-only" htmlFor={`rename-${topic.id}`}>
                      {t('notes.renameTopic', { name: topic.name })}
                    </label>
                    <input
                      id={`rename-${topic.id}`}
                      value={renameValue}
                      autoFocus
                      onChange={(event) => setRenameValue(event.target.value)}
                      onBlur={() => submitRename(topic)}
                      onKeyDown={(event) => {
                        if (event.key === 'Escape') setRenaming(null)
                      }}
                    />
                  </form>
                ) : (
                  <div className={dropTarget === topic.id ? 'topic-row-wrap is-drop' : 'topic-row-wrap'}>
                    <button
                      type="button"
                      className={filter === topic.id ? 'topic-row is-current' : 'topic-row'}
                      aria-current={filter === topic.id ? 'true' : undefined}
                      onClick={() => onFilter(topic.id)}
                      onDragOver={(event) => onDragOver(event, topic.id)}
                      onDragLeave={() => setDropTarget(null)}
                      onDrop={(event) => onDrop(event, topic.id)}
                    >
                      <span className="topic-name">{topic.name}</span>
                      <span className="topic-count">{topic.documentCount}</span>
                    </button>
                    <button
                      type="button"
                      className="topic-icon"
                      aria-label={t('notes.renameTopic', { name: topic.name })}
                      onClick={() => {
                        if (!guard()) return
                        setRenaming(topic.id)
                        setRenameValue(topic.name)
                      }}
                    >
                      {t('notes.rename')}
                    </button>
                    <button
                      type="button"
                      className="topic-icon"
                      aria-label={t('notes.deleteTopicNamed', { name: topic.name })}
                      onClick={() => {
                        if (!guard()) return
                        setPendingDelete(topic)
                      }}
                    >
                      {t('notes.delete')}
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
          <form
            className="topic-create"
            onSubmit={(event) => {
              event.preventDefault()
              submitCreate()
            }}
          >
            <label htmlFor="new-topic">{t('notes.newTopic')}</label>
            <div className="topic-create-row">
              <input
                id="new-topic"
                value={draft}
                maxLength={80}
                placeholder={t('notes.topicPlaceholder')}
                onChange={(event) => {
                  setDraft(event.target.value)
                  setDraftError(null)
                }}
              />
              <button type="submit" className="button">
                {t('notes.add')}
              </button>
            </div>
            {draftError ? <p role="alert">{mapUserFacingMessage(draftError)}</p> : null}
          </form>
          {onLinkTopic && topics.some((topic) => topic.id === filter) ? (
            <StudyLinkPicker
              id={`topic-link-${filter}`}
              legend={t('notes.linkTopic')}
              value={{
                moduleId: topics.find((topic) => topic.id === filter)?.moduleId ?? null,
                taskId: topics.find((topic) => topic.id === filter)?.taskId ?? null,
              }}
              onChange={(link) => {
                if (typeof filter === 'string') onLinkTopic(filter, link)
              }}
            />
          ) : null}
        </div>
      )}
      {pendingDelete ? (
        <ConfirmDialog
          title={deleteTopicCopy(pendingDelete.name).title}
          body={deleteTopicCopy(pendingDelete.name).body}
          confirmLabel={t('notes.deleteTopic')}
          onCancel={() => setPendingDelete(null)}
          onConfirm={() => {
            const topic = pendingDelete
            setPendingDelete(null)
            onDelete(topic)
          }}
        />
      ) : null}
    </motion.aside>
  )
}

function TopicDrop({
  label,
  current,
  active,
  onOpen,
  onDragOver,
  onDragLeave,
  onDrop,
}: {
  label: string
  current: boolean
  active: boolean
  onOpen: () => void
  onDragOver: (event: React.DragEvent) => void
  onDragLeave: () => void
  onDrop: (event: React.DragEvent) => void
}) {
  return (
    <li>
      <button
        type="button"
        className={current ? 'topic-row is-current' : active ? 'topic-row is-drop' : 'topic-row'}
        aria-current={current ? 'page' : undefined}
        onClick={onOpen}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
      >
        <span>{label}</span>
      </button>
    </li>
  )
}
