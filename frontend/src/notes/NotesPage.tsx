import { useEffect, useRef, useState } from 'react'
import { Outlet, useMatch, useNavigate } from 'react-router-dom'

import { signedOutForCertain } from '../device'
import { mapUserFacingMessage, useI18n } from '../i18n'
import { readCurrentStudent } from '../identity/accountClient'
import { usePrefersReducedMotion } from '../public/usePrefersReducedMotion'
import SiteFooter from '../shell/SiteFooter'
import SiteHeader from '../shell/SiteHeader'
import StudyLinkPicker from '../study-link/StudyLinkPicker'
import type { StudyLinkValue } from '../study-link/options'
import ConfirmDialog from './ConfirmDialog'
import DocumentGrid from './DocumentGrid'
import DocumentViewer, { viewerFileUrl } from './DocumentViewer'
import { writesRequireSignIn, type NotesPrincipal } from './guestGate'
import { dragHasFiles } from './noteDrag'
import {
  createTopic,
  deleteDocument,
  deleteDocuments,
  deleteTopic,
  documentFileUrl,
  getDocument,
  listDocuments,
  listTopics,
  loadStudyWeek,
  updateDocument,
  updateTopic,
  uploadDocuments,
  type NotesFailure,
} from './notesClient'
import { GuestPanel, SignInDialog } from './NotesGuestViews'
import {
  SIDEBAR_STORAGE_KEY,
  deleteNotesCopy,
  emptyWeekPoints,
  partitionUpload,
  seriesFromStudyWeek,
  sidebarStateFromStored,
  topicNameError,
  updateSelection,
  uploadErrorMessage,
  weekHasStudy,
  type NoteDocument,
  type NoteTopic,
  type ReadingProgress,
  type SelectMode,
  type SidebarState,
  type TopicFilter,
  type UploadFileError,
  type WeekPoint,
} from './notesModel'
import NotesToolbar from './NotesToolbar'
import TopicSidebar from './TopicSidebar'
import WeeklyStudyChart from './WeeklyStudyChart'
import './notes.css'

export default function NotesPage() {
  const { t } = useI18n()
  const navigate = useNavigate()
  const reduced = usePrefersReducedMotion()
  const wide = useMinWidth(760)
  const match = useMatch('/notes/d/:documentId')
  const routeId = match?.params.documentId

  const [principal, setPrincipal] = useState<NotesPrincipal>('unknown')
  const [topics, setTopics] = useState<NoteTopic[]>([])
  const [documents, setDocuments] = useState<NoteDocument[]>([])
  const [filter, setFilter] = useState<TopicFilter>('all')
  const [sidebar, setSidebar] = useState<SidebarState>('open')
  const [selecting, setSelecting] = useState(false)
  const [selected, setSelected] = useState<string[]>([])
  const [anchorId, setAnchorId] = useState<string | null>(null)
  const [week, setWeek] = useState<WeekPoint[]>(() => emptyWeekPoints())
  const [lastWeek, setLastWeek] = useState<WeekPoint[]>(() => emptyWeekPoints())
  const [weekNote, setWeekNote] = useState<'none' | 'unavailable' | ''>('none')
  const [fileErrors, setFileErrors] = useState<UploadFileError[]>([])
  const [banner, setBanner] = useState<string | null>(null)
  const [libraryMissing, setLibraryMissing] = useState(false)
  const [signIn, setSignIn] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [shareId, setShareId] = useState<string | null>(null)
  const [dropping, setDropping] = useState(false)
  const [opened, setOpened] = useState<NoteDocument | null>(null)
  const [viewerMissing, setViewerMissing] = useState(false)

  const filterRef = useRef(filter)
  filterRef.current = filter
  const signedIn = principal === 'student'

  useEffect(() => {
    setSidebar(readSidebar())
  }, [])

  useEffect(() => {
    let active = true
    void readCurrentStudent().then((student) => {
      if (!active) return
      setPrincipal(student ? 'student' : 'guest')
      if (!student) {
        setWeek(emptyWeekPoints())
        setLastWeek(emptyWeekPoints())
        setWeekNote('none')
      }
    })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (principal !== 'student') return
    let active = true
    void refresh(filter).then((alive) => {
      if (!active || !alive) return
    })
    return () => {
      active = false
    }
    // refresh is recreated each render; the filter and principal are the real triggers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [principal, filter])

  const processing = documents.some((document) => document.status === 'processing')
  useEffect(() => {
    if (principal !== 'student' || !processing) return
    const timer = window.setInterval(() => {
      void listDocuments(filterRef.current).then((result) => {
        if (result.ok) setDocuments(result.data)
        else if (result.kind === 'unauthenticated') void dropToGuestIfConfirmed()
      })
    }, 2000)
    return () => window.clearInterval(timer)
  }, [principal, processing])

  useEffect(() => {
    if (!routeId || principal === 'unknown') {
      setViewerMissing(false)
      return
    }
    const known = documents.find((document) => document.id === routeId)
    if (known) {
      setOpened(known)
      setViewerMissing(false)
      return
    }
    if (principal !== 'student') return
    let active = true
    void getDocument(routeId).then(async (result) => {
      if (!active) return
      if (result.ok) {
        setOpened(result.data)
        setViewerMissing(false)
        return
      }
      if (result.kind === 'unauthenticated') {
        await dropToGuestIfConfirmed()
        return
      }
      setOpened(null)
      setViewerMissing(true)
    })
    return () => {
      active = false
    }
  }, [routeId, documents, principal])

  const needSignIn = () => setSignIn(true)

  const dropToGuestIfConfirmed = async () => {
    if (await signedOutForCertain(localStorage)) {
      setPrincipal('guest')
      needSignIn()
      return true
    }
    setBanner(t('notes.accountUnreachable'))
    return false
  }

  const ensureStudent = () => {
    if (!writesRequireSignIn(principal)) return true
    needSignIn()
    return false
  }

  /** Shared error handling for authenticated Notes mutations (redirects expired sessions to guest). */
  const handleFailure = async (failure: NotesFailure, notFoundMessage?: string) => {
    if (failure.kind === 'unauthenticated') {
      await dropToGuestIfConfirmed()
      return
    }
    setBanner(failure.kind === 'not_found' && notFoundMessage ? notFoundMessage : failure.message)
  }

  const runTopicMutation = async <T,>(
    request: () => Promise<{ ok: true; data: T } | NotesFailure>,
    onSuccess?: () => Promise<void> | void,
  ) => {
    if (!ensureStudent()) return
    const result = await request()
    if (!result.ok) {
      await handleFailure(result)
      return
    }
    if (onSuccess) await onSuccess()
    else await refresh()
  }

  async function refresh(nextFilter = filterRef.current) {
    const [topicResult, documentResult, weekResult] = await Promise.all([
      listTopics(),
      listDocuments(nextFilter),
      loadStudyWeek(),
    ])
    if (!topicResult.ok && topicResult.kind === 'unauthenticated') {
      if (await dropToGuestIfConfirmed()) {
        setWeek(emptyWeekPoints())
        setLastWeek(emptyWeekPoints())
      }
      return false
    }
    if (!documentResult.ok && documentResult.kind === 'unauthenticated') {
      await dropToGuestIfConfirmed()
      return false
    }
    setTopics(topicResult.ok ? topicResult.data : [])
    setDocuments(documentResult.ok ? documentResult.data : [])
    const missingLibrary =
      !topicResult.ok &&
      !documentResult.ok &&
      (topicResult.kind === 'not_found' || topicResult.kind === 'unavailable')
    setLibraryMissing(missingLibrary)
    if (!topicResult.ok && !missingLibrary) setBanner(topicResult.message)
    if (weekResult.ok) {
      const points = seriesFromStudyWeek(weekResult.data)
      const previous = seriesFromStudyWeek(weekResult.data, 'lastWeekViewerHours')
      setWeek(points)
      setLastWeek(previous)
      setWeekNote(weekHasStudy(points) || weekHasStudy(previous) ? '' : 'none')
    } else if (weekResult.kind === 'unauthenticated') {
      setWeek(emptyWeekPoints())
      setLastWeek(emptyWeekPoints())
    } else {
      setWeek(emptyWeekPoints())
      setLastWeek(emptyWeekPoints())
      setWeekNote('unavailable')
    }
    return true
  }

  async function linkNote(id: string, link: StudyLinkValue) {
    if (!ensureStudent()) return
    const result = await updateDocument(id, link)
    if (!result.ok) {
      await handleFailure(result)
      return
    }
    setDocuments((current) => current.map((document) => (document.id === id ? result.data : document)))
    setOpened((current) => (current && current.id === id ? result.data : current))
  }

  const onUpload = async (files: File[], topicId: string | null) => {
    if (!ensureStudent()) return
    const checked = partitionUpload(files)
    const target = topicId ?? (filter !== 'all' && filter !== 'uncategorized' ? filter : null)
    if (checked.accepted.length === 0) {
      setFileErrors(checked.rejected)
      return
    }
    const result = await uploadDocuments(checked.accepted, target)
    if (!result.ok) {
      if (result.kind === 'unauthenticated') {
        await dropToGuestIfConfirmed()
        return
      }
      setFileErrors([...checked.rejected, ...(result.errors ?? [])])
      setBanner(result.kind === 'not_found' ? t('notes.uploadUnavailable') : result.message)
      return
    }
    setFileErrors([...checked.rejected, ...result.data.errors])
    setBanner(null)
    setLibraryMissing(false)
    await refresh()
  }

  const onMove = async (ids: string[], topicId: string | null) => {
    if (!ensureStudent()) return
    const results = await Promise.all(ids.map((id) => updateDocument(id, { topicId })))
    if (results.some((result) => !result.ok && result.kind === 'unauthenticated')) {
      await dropToGuestIfConfirmed()
      return
    }
    const failed = results.find((result) => !result.ok)
    if (failed && !failed.ok) setBanner(failed.kind === 'not_found' ? t('notes.moveFailed') : failed.message)
    await refresh()
  }

  const onSelect = (mode: SelectMode, id: string) => {
    setSelecting(true)
    const ordered = documents.map((document) => document.id)
    const next = updateSelection(ordered, selected, anchorId, id, mode)
    setSelected(next.selected)
    setAnchorId(next.anchorId)
  }

  const removeSelected = async () => {
    if (!ensureStudent()) return
    const ids = [...selected]
    setConfirmDelete(false)
    const result = ids.length === 1 ? await deleteDocument(ids[0] ?? '') : await deleteDocuments(ids)
    if (!result.ok) {
      await handleFailure(result, t('notes.deleteFailed'))
      return
    }
    setSelected([])
    setSelecting(false)
    setShareId(null)
    await refresh()
  }

  const topicLabel =
    filter === 'all'
      ? t('notes.allNotes')
      : filter === 'uncategorized'
        ? t('notes.uncategorized')
        : topics.find((topic) => topic.id === filter)?.name ?? t('notes.topic')

  const viewing = routeId ? documents.find((document) => document.id === routeId) ?? opened : null
  const deleteCopy = deleteNotesCopy(selected.length)
  const emptyWeekLabel =
    weekNote === 'unavailable' ? t('notes.studyUnavailable') : weekNote === 'none' ? t('notes.noStudy') : ''

  return (
    <>
      <SiteHeader />
      <main className="notes-page">
        <div className="notes-shell">
          <TopicSidebar
            collapsed={sidebar === 'collapsed'}
            wide={wide}
            reduced={reduced}
            topics={topics}
            filter={filter}
            signedIn={signedIn}
            onNeedSignIn={needSignIn}
            onToggle={() => {
              const next = sidebar === 'collapsed' ? 'open' : 'collapsed'
              setSidebar(next)
              writeSidebar(next)
            }}
            onFilter={(next) => {
              setFilter(next)
              setSelected([])
              setAnchorId(null)
            }}
            onCreate={(name) => {
              if (topicNameError(name)) return
              void runTopicMutation(() => createTopic(name))
            }}
            onRename={(id, name) => void runTopicMutation(() => updateTopic(id, { name }))}
            onLinkTopic={(id, link) => void runTopicMutation(() => updateTopic(id, link))}
            onDelete={(topic) =>
              void runTopicMutation(
                () => deleteTopic(topic.id),
                async () => {
                  const nextFilter = filter === topic.id ? 'all' : filterRef.current
                  if (filter === topic.id) setFilter('all')
                  await refresh(nextFilter)
                },
              )
            }
            onDropDocuments={(topicId, ids) => void onMove(ids, topicId)}
            onDropFiles={(topicId, files) => void onUpload(files, topicId)}
          />

          <div className="notes-main">
            <NotesToolbar
              topicLabel={topicLabel}
              topics={topics}
              selecting={selecting}
              selectedCount={selected.length}
              signedIn={signedIn}
              onNeedSignIn={needSignIn}
              onUpload={(files) => void onUpload(files, null)}
              onToggleSelect={() => {
                setSelecting((current) => !current)
                setSelected([])
                setAnchorId(null)
              }}
              onDelete={() => {
                if (!ensureStudent()) return
                if (selected.length === 0) return
                setConfirmDelete(true)
              }}
              onMove={(topicId) => void onMove(selected, topicId)}
            />
            <div
              className={dropping ? 'notes-stage is-dropping' : 'notes-stage'}
              onDragEnter={(event) => {
                if (!dragHasFiles(event.dataTransfer)) return
                event.preventDefault()
                setDropping(true)
              }}
              onDragOver={(event) => {
                if (!dragHasFiles(event.dataTransfer)) return
                event.preventDefault()
              }}
              onDragLeave={(event) => {
                if (event.currentTarget.contains(event.relatedTarget as Node | null)) return
                setDropping(false)
              }}
              onDrop={(event) => {
                if (!dragHasFiles(event.dataTransfer)) return
                event.preventDefault()
                setDropping(false)
                void onUpload([...event.dataTransfer.files], null)
              }}
            >
              {principal === 'unknown' ? <p className="notes-status">{t('notes.loading')}</p> : null}
              {banner ? (
                <p className="notes-banner" role="status">
                  {mapUserFacingMessage(banner)}
                </p>
              ) : null}
              {fileErrors.length > 0 ? (
                <ul className="notes-file-errors" role="alert">
                  {fileErrors.map((error, index) => (
                    <li key={`${error.name}-${error.error}-${index}`}>
                      {error.name}: {uploadErrorMessage(error.error)}
                    </li>
                  ))}
                </ul>
              ) : null}
              {!signedIn && principal !== 'unknown' ? <GuestPanel /> : null}
              {signedIn && libraryMissing ? <p className="notes-empty">{t('notes.libraryMissing')}</p> : null}
              {signedIn && !libraryMissing && documents.length === 0 && principal === 'student' ? (
                <p className="notes-empty">{t('notes.empty')}</p>
              ) : null}
              {dropping ? <p className="notes-drop">{t('notes.drop')}</p> : null}
              {documents.length > 0 ? (
                <DocumentGrid
                  documents={documents}
                  selected={selected}
                  selecting={selecting}
                  shareId={shareId}
                  reduced={reduced}
                  onOpen={(id) => navigate(`/notes/d/${id}`)}
                  onSelect={onSelect}
                  onToggleShare={(id) => {
                    if (!ensureStudent()) return
                    setShareId((current) => (current === id ? null : id))
                  }}
                  onShareClose={() => setShareId(null)}
                  onNeedSignIn={() => {
                    void dropToGuestIfConfirmed()
                  }}
                />
              ) : null}
            </div>
            <WeeklyStudyChart
              points={week}
              secondary={{ label: t('notes.lastWeek'), points: lastWeek }}
              emptyLabel={emptyWeekLabel}
              reducedMotion={reduced}
            />
          </div>
        </div>
        <Outlet />
      </main>
      <SiteFooter />
      {signIn ? <SignInDialog onClose={() => setSignIn(false)} /> : null}
      {confirmDelete ? (
        <ConfirmDialog
          title={deleteCopy.title}
          body={deleteCopy.body}
          confirmLabel={deleteCopy.confirm}
          onCancel={() => setConfirmDelete(false)}
          onConfirm={() => void removeSelected()}
        />
      ) : null}
      {viewing ? (
        <DocumentViewer
          key={viewing.id}
          document={viewing}
          fileUrl={viewerFileUrl(viewing, (kind) => documentFileUrl(viewing.id, kind))}
          downloadUrl={documentFileUrl(viewing.id, 'original')}
          variant="modal"
          readOnly={!signedIn}
          trackStudy={signedIn}
          onClose={() => navigate('/notes')}
          onProgress={(progress) => applyProgress(viewing.id, progress, setDocuments, setOpened)}
          link={
            signedIn ? (
              <StudyLinkPicker
                id={`note-link-${viewing.id}`}
                legend={t('notes.linkNote')}
                value={{ moduleId: viewing.moduleId ?? null, taskId: viewing.taskId ?? null }}
                onChange={(link) => {
                  void linkNote(viewing.id, link)
                }}
              />
            ) : null
          }
        />
      ) : null}
      {viewerMissing ? (
        <ConfirmDialog
          title={t('notes.notFoundTitle')}
          body={t('notes.notFoundBody')}
          confirmLabel={t('notes.backToNotes')}
          onConfirm={() => {
            setViewerMissing(false)
            navigate('/notes')
          }}
          onCancel={() => {
            setViewerMissing(false)
            navigate('/notes')
          }}
        />
      ) : null}
    </>
  )
}

function applyProgress(
  id: string,
  progress: ReadingProgress,
  setDocuments: (update: (current: NoteDocument[]) => NoteDocument[]) => void,
  setOpened: (update: (current: NoteDocument | null) => NoteDocument | null) => void,
) {
  const merge = (document: NoteDocument): NoteDocument => (document.id === id ? { ...document, progress } : document)
  setDocuments((current) => current.map(merge))
  setOpened((current) => (current && current.id === id ? { ...current, progress } : current))
}

function readSidebar(): SidebarState {
  try {
    return sidebarStateFromStored(localStorage.getItem(SIDEBAR_STORAGE_KEY))
  } catch {
    return 'open'
  }
}

function writeSidebar(state: SidebarState) {
  try {
    localStorage.setItem(SIDEBAR_STORAGE_KEY, state)
  } catch {
    /* Private mode can reject the write. The toggle still works for this visit. */
  }
}

function useMinWidth(px: number) {
  const query = `(min-width: ${px}px)`
  const [matches, setMatches] = useState(() => (typeof window === 'undefined' ? true : window.matchMedia(query).matches))
  useEffect(() => {
    if (typeof window === 'undefined') return
    const media = window.matchMedia(query)
    const apply = () => setMatches(media.matches)
    apply()
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [query])
  return matches
}
