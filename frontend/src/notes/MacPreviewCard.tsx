import { useState } from 'react'
import { motion } from 'framer-motion'
import { useI18n } from '../i18n'
import { documentThumbUrl } from './notesClient'
import { cardPercent, type NoteDocument, type SelectMode, type ShareLink } from './notesModel'
import ShareMenu from './ShareMenu'

type Props = {
  document: NoteDocument
  selected: boolean
  selecting: boolean
  shareOpen: boolean
  reduced: boolean
  onOpen: () => void
  onSelect: (mode: SelectMode) => void
  onToggleShare: () => void
  onShareClose: () => void
  onNeedSignIn: () => void
  onDragStart: (event: React.DragEvent<HTMLElement>) => void
}

export default function MacPreviewCard({
  document,
  selected,
  selecting,
  shareOpen,
  reduced,
  onOpen,
  onSelect,
  onToggleShare,
  onShareClose,
  onNeedSignIn,
  onDragStart,
}: Props) {
  const { t } = useI18n()
  const [thumbFailed, setThumbFailed] = useState(false)
  const [shareLink, setShareLink] = useState<ShareLink | null>(null)
  const percent = cardPercent(document.progress)
  const extension = (document.ext || 'file').toUpperCase()
  const showThumb = document.thumbAvailable && !thumbFailed && document.status !== 'preview_failed'
  const preparing = document.status === 'processing' && !showThumb

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      onOpen()
      return
    }
    if (event.key === ' ') {
      event.preventDefault()
      if (selecting) onSelect('toggle')
      else onOpen()
    }
  }

  const onClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (event.shiftKey) {
      onSelect('range')
      return
    }
    if (event.metaKey || event.ctrlKey || selecting) {
      onSelect('toggle')
      return
    }
    onOpen()
  }

  return (
    <motion.div
      initial={reduced ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 380, damping: 32 }}
    >
    <article
      className={selected ? 'mac-card is-selected' : 'mac-card'}
      draggable
      onDragStart={onDragStart}
    >
      <div className="mac-progress-row">
        {selecting ? (
          <label className="mac-check">
            <input
              type="checkbox"
              checked={selected}
              onChange={() => onSelect('toggle')}
              aria-label={t('notes.selectNote', { name: document.name })}
            />
          </label>
        ) : null}
        <div
          className="mac-progress"
          role="progressbar"
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={t('notes.readingProgress', { name: document.name })}
        >
          <span style={{ width: `${percent}%` }} />
        </div>
        <span className="mac-percent">{percent}%</span>
      </div>
      <button
        type="button"
        className="mac-share"
        data-share-toggle=""
        aria-expanded={shareOpen}
        aria-haspopup="menu"
        aria-label={t('notes.shareNote', { name: document.name })}
        onClick={(event) => {
          event.stopPropagation()
          onToggleShare()
        }}
      >
        {t('notes.share')}
      </button>
      {shareOpen ? (
        <ShareMenu
          documentId={document.id}
          name={document.name}
          link={shareLink}
          reduced={reduced}
          onLink={setShareLink}
          onClose={onShareClose}
          onUnauthenticated={onNeedSignIn}
        />
      ) : null}
      <div
        className="mac-window"
        role="button"
        tabIndex={0}
        aria-label={document.name}
        onClick={onClick}
        onKeyDown={onKeyDown}
      >
        <div className="mac-titlebar">
          <span className="mac-lights" aria-hidden="true">
            <i className="mac-light mac-light-red" />
            <i className="mac-light mac-light-yellow" />
            <i className="mac-light mac-light-green" />
          </span>
          <span className="mac-name" title={document.name}>
            {document.name}
          </span>
        </div>
        <div className={preparing ? 'mac-body is-preparing' : 'mac-body'}>
          {showThumb ? (
            <img
              src={documentThumbUrl(document.id)}
              alt=""
              onError={() => setThumbFailed(true)}
            />
          ) : preparing ? (
            <p>{t('notes.preparing')}</p>
          ) : (
            <div className="mac-fallback">
              <span aria-hidden="true">{extension}</span>
              {document.status === 'preview_failed' ? <small>{t('notes.previewUnavailable')}</small> : null}
            </div>
          )}
        </div>
      </div>
    </article>
    </motion.div>
  )
}
