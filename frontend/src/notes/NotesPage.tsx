import { Outlet } from 'react-router-dom'

import { mapUserFacingMessage, useI18n } from '../i18n'
import SiteFooter from '../shell/SiteFooter'
import SiteHeader from '../shell/SiteHeader'
import StudyLinkPicker from '../study-link/StudyLinkPicker'
import ConfirmDialog from './ConfirmDialog'
import DocumentGrid from './DocumentGrid'
import DocumentViewer, { viewerFileUrl } from './DocumentViewer'
import { dragHasFiles } from './noteDrag'
import { documentFileUrl } from './notesClient'
import { GuestPanel, SignInDialog } from './NotesGuestViews'
import { uploadErrorMessage } from './notesModel'
import NotesToolbar from './NotesToolbar'
import TopicSidebar from './TopicSidebar'
import WeeklyStudyChart from './WeeklyStudyChart'
import { applyProgress } from './notesLayout'
import { useNotesPage } from './useNotesPage'
import './notes.css'

export default function NotesPage() {
  const { t } = useI18n()
  const page = useNotesPage()

  return (
    <>
      <SiteHeader />
      <main className="notes-page">
        <div className="notes-shell">
          <TopicSidebar
            collapsed={page.sidebar === 'collapsed'}
            wide={page.wide}
            reduced={page.reduced}
            topics={page.topics}
            filter={page.filter}
            signedIn={page.signedIn}
            onNeedSignIn={page.needSignIn}
            onToggle={() => {
              const next = page.sidebar === 'collapsed' ? 'open' : 'collapsed'
              page.setSidebar(next)
              page.writeSidebar(next)
            }}
            onFilter={(next) => {
              page.setFilter(next)
              page.setSelected([])
              page.setAnchorId(null)
            }}
            onCreate={(name) => {
              if (page.topicNameError(name)) return
              void page.runTopicMutation(() => page.createTopic(name))
            }}
            onRename={(id, name) => void page.runTopicMutation(() => page.updateTopic(id, { name }))}
            onLinkTopic={(id, link) => void page.runTopicMutation(() => page.updateTopic(id, link))}
            onDelete={(topic) =>
              void page.runTopicMutation(
                () => page.deleteTopic(topic.id),
                async () => {
                  const nextFilter = page.filter === topic.id ? 'all' : page.filterRef.current
                  if (page.filter === topic.id) page.setFilter('all')
                  await page.refresh(nextFilter)
                },
              )
            }
            onDropDocuments={(topicId, ids) => void page.onMove(ids, topicId)}
            onDropFiles={(topicId, files) => void page.onUpload(files, topicId)}
          />

          <div className="notes-main">
            <NotesToolbar
              topicLabel={page.topicLabel}
              topics={page.topics}
              selecting={page.selecting}
              selectedCount={page.selected.length}
              signedIn={page.signedIn}
              onNeedSignIn={page.needSignIn}
              onUpload={(files) => void page.onUpload(files, null)}
              onToggleSelect={() => {
                page.setSelecting((current) => !current)
                page.setSelected([])
                page.setAnchorId(null)
              }}
              onDelete={() => {
                if (!page.ensureStudent()) return
                if (page.selected.length === 0) return
                page.setConfirmDelete(true)
              }}
              onMove={(topicId) => void page.onMove(page.selected, topicId)}
            />
            <div
              className={page.dropping ? 'notes-stage is-dropping' : 'notes-stage'}
              onDragEnter={(event) => {
                if (!dragHasFiles(event.dataTransfer)) return
                event.preventDefault()
                page.setDropping(true)
              }}
              onDragOver={(event) => {
                if (!dragHasFiles(event.dataTransfer)) return
                event.preventDefault()
              }}
              onDragLeave={(event) => {
                if (event.currentTarget.contains(event.relatedTarget as Node | null)) return
                page.setDropping(false)
              }}
              onDrop={(event) => {
                if (!dragHasFiles(event.dataTransfer)) return
                event.preventDefault()
                page.setDropping(false)
                void page.onUpload([...event.dataTransfer.files], null)
              }}
            >
              {page.principal === 'unknown' ? <p className="notes-status">{t('notes.loading')}</p> : null}
              {page.banner ? (
                <p className="notes-banner" role="status">
                  {mapUserFacingMessage(page.banner)}
                </p>
              ) : null}
              {page.fileErrors.length > 0 ? (
                <ul className="notes-file-errors" role="alert">
                  {page.fileErrors.map((error, index) => (
                    <li key={`${error.name}-${error.error}-${index}`}>
                      {error.name}: {uploadErrorMessage(error.error)}
                    </li>
                  ))}
                </ul>
              ) : null}
              {!page.signedIn && page.principal !== 'unknown' ? <GuestPanel /> : null}
              {page.signedIn && page.libraryMissing ? <p className="notes-empty">{t('notes.libraryMissing')}</p> : null}
              {page.signedIn && !page.libraryMissing && page.documents.length === 0 && page.principal === 'student' ? (
                <p className="notes-empty">{t('notes.empty')}</p>
              ) : null}
              {page.dropping ? <p className="notes-drop">{t('notes.drop')}</p> : null}
              {page.documents.length > 0 ? (
                <DocumentGrid
                  documents={page.documents}
                  selected={page.selected}
                  selecting={page.selecting}
                  shareId={page.shareId}
                  reduced={page.reduced}
                  onOpen={(id) => page.navigate(`/notes/d/${id}`)}
                  onSelect={page.onSelect}
                  onToggleShare={(id) => {
                    if (!page.ensureStudent()) return
                    page.setShareId((current) => (current === id ? null : id))
                  }}
                  onShareClose={() => page.setShareId(null)}
                  onNeedSignIn={() => {
                    void page.dropToGuestIfConfirmed()
                  }}
                />
              ) : null}
            </div>
            <WeeklyStudyChart
              points={page.week}
              secondary={{ label: t('notes.lastWeek'), points: page.lastWeek }}
              emptyLabel={page.emptyWeekLabel}
              reducedMotion={page.reduced}
            />
          </div>
        </div>
        <Outlet />
      </main>
      <SiteFooter />
      {page.signIn ? <SignInDialog onClose={() => page.setSignIn(false)} /> : null}
      {page.confirmDelete ? (
        <ConfirmDialog
          title={page.deleteCopy.title}
          body={page.deleteCopy.body}
          confirmLabel={page.deleteCopy.confirm}
          onCancel={() => page.setConfirmDelete(false)}
          onConfirm={() => void page.removeSelected()}
        />
      ) : null}
      {page.viewing ? (
        <DocumentViewer
          key={page.viewing.id}
          document={page.viewing}
          fileUrl={viewerFileUrl(page.viewing, (kind) => documentFileUrl(page.viewing!.id, kind))}
          downloadUrl={documentFileUrl(page.viewing.id, 'original')}
          variant="modal"
          readOnly={!page.signedIn}
          trackStudy={page.signedIn}
          onClose={() => page.navigate('/notes')}
          onProgress={(progress) => applyProgress(page.viewing!.id, progress, page.setDocuments, page.setOpened)}
          link={
            page.signedIn ? (
              <StudyLinkPicker
                id={`note-link-${page.viewing.id}`}
                legend={t('notes.linkNote')}
                value={{ moduleId: page.viewing.moduleId ?? null, taskId: page.viewing.taskId ?? null }}
                onChange={(link) => {
                  void page.linkNote(page.viewing!.id, link)
                }}
              />
            ) : null
          }
        />
      ) : null}
      {page.viewerMissing ? (
        <ConfirmDialog
          title={t('notes.notFoundTitle')}
          body={t('notes.notFoundBody')}
          confirmLabel={t('notes.backToNotes')}
          onConfirm={() => {
            page.setViewerMissing(false)
            page.navigate('/notes')
          }}
          onCancel={() => {
            page.setViewerMissing(false)
            page.navigate('/notes')
          }}
        />
      ) : null}
    </>
  )
}
