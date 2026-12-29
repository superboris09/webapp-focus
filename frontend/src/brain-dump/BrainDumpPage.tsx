import { Link } from 'react-router-dom'

import { mapUserFacingMessage, useI18n } from '../i18n'
import { returnQuery } from '../identity/returnPath'
import SiteFooter from '../shell/SiteFooter'
import SiteHeader from '../shell/SiteHeader'
import BrainDumpBoard from './BrainDumpBoard'
import BrainDumpCapture from './BrainDumpCapture'
import { storageLabel } from './model'
import ParkedThoughtsPanel from './ParkedThoughtsPanel'
import { useBrainDumpPage } from './useBrainDumpPage'
import './brainDump.css'

export default function BrainDumpPage() {
  const { t } = useI18n()
  const page = useBrainDumpPage()
  const signIn = `/login${returnQuery('/brain-dump')}`

  return (
    <>
      <SiteHeader />
      <main className="brain-dump">
        <p className="kicker">{t('brainDump.kicker')}</p>
        <h1>{t('brainDump.title')}</h1>
        <p className="brain-dump-lead">{t('brainDump.lead')}</p>
        {page.mode === 'student' ? (
          <p className="brain-dump-note">{storageLabel(page.mode, page.guestAccount)}</p>
        ) : (
          <p className="brain-dump-note">
            {storageLabel(page.mode)} <Link to={signIn}>{t('brainDump.signIn')}</Link>
            {t('brainDump.signInKeep')}
          </p>
        )}

        <ParkedThoughtsPanel
          choiceCount={page.choiceCount}
          rows={page.rows}
          editId={page.parkEditId}
          editText={page.parkEditText}
          onEditTextChange={page.setParkEditText}
          onStartEdit={(id, text) => {
            page.setParkEditId(id)
            page.setParkEditText(text)
          }}
          onCancelEdit={() => page.setParkEditId(null)}
          onSaveEdit={(id) => void page.onSaveParked(id)}
          onRetry={(id) => void page.onRetryParked(id)}
          onDiscard={page.onDiscardParked}
        />

        {page.mode === 'student' && page.guestCount > 0 ? (
          <div className="brain-dump-banner">
            <p>{t('brainDump.guestThoughts')}</p>
            <button type="button" className="button button-solid" onClick={() => void page.onImport()}>
              {t('brainDump.bringIn')}
            </button>
          </div>
        ) : null}
        {page.loadProblem ? (
          <p className="brain-dump-alert" role="alert">
            {mapUserFacingMessage(page.loadProblem)}
          </p>
        ) : null}
        {page.error ? (
          <p className="brain-dump-alert" role="alert">
            {mapUserFacingMessage(page.error)}
          </p>
        ) : null}
        {page.held ? (
          <div className="brain-dump-held">
            <p>{page.held}</p>
            <button
              type="button"
              className="button"
              onClick={() => {
                page.onField(page.held ?? '')
                page.setHeld(null)
                page.inputRef.current?.focus()
              }}
            >
              {t('brainDump.putBack')}
            </button>
          </div>
        ) : null}
        {page.status ? (
          <p className="brain-dump-note" role="status">
            {mapUserFacingMessage(page.status)}
          </p>
        ) : null}

        <BrainDumpCapture
          field={page.field}
          inputRef={page.inputRef}
          onField={page.onField}
          onCapture={(typed) => void page.onCapture(typed)}
        />

        <BrainDumpBoard
          phase={page.phase}
          mode={page.mode}
          items={page.items}
          bucket={page.bucket}
          pending={page.pending}
          editingId={page.editingId}
          editingText={page.editingText}
          confirmId={page.confirmId}
          now={page.now}
          loadProblem={page.loadProblem}
          onTabKey={page.onTabKey}
          onBucket={page.setBucket}
          onEditingTextChange={page.setEditingText}
          onStartEdit={(item) => {
            page.setEditingId(item.id)
            page.setEditingText(item.text)
            page.setConfirmId(null)
          }}
          onCancelEdit={() => page.setEditingId(null)}
          onSaveEdit={(id) => void page.onEdit(id)}
          onDone={(id, done) => void page.onDone(id, done)}
          onSort={(id, nextBucket) => void page.onSort(id, nextBucket)}
          onRequestDelete={(id) => page.setConfirmId(id)}
          onCancelDelete={() => page.setConfirmId(null)}
          onConfirmDelete={(id) => void page.onDelete(id)}
        />
      </main>
      {page.toast ? (
        <div className="brain-dump-toast" role="status">
          <p>
            {t('brainDump.discarded')} <span className="sr-only">{t('brainDump.inTrash', { text: page.toast.label })}</span>
          </p>
          <button
            type="button"
            className="button"
            onClick={() => void page.onSort(page.toast!.id, page.items.find((item) => item.id === page.toast!.id)?.discardedFrom ?? 'inbox')}
          >
            {t('brainDump.undo')}
          </button>
        </div>
      ) : null}
      <SiteFooter />
    </>
  )
}
