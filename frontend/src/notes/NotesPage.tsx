import { useEffect, useRef, useState } from 'react'
import { Link, Outlet, useMatch, useNavigate } from 'react-router-dom'
import { signedOutForCertain } from '../device'
import { readCurrentStudent } from '../identity/accountClient'
import { usePrefersReducedMotion } from '../public/usePrefersReducedMotion'
import SiteFooter from '../shell/SiteFooter'
import SiteHeader from '../shell/SiteHeader'
import ConfirmDialog from './ConfirmDialog'
import DocumentGrid from './DocumentGrid'
import DocumentViewer, { viewerFileUrl } from './DocumentViewer'
import { GUEST_SIGN_IN_COPY, NOTES_LOGIN_HREF, NOTES_SIGNUP_HREF, writesRequireSignIn, type NotesPrincipal } from './guestGate'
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
} from './notesClient'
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
import StudyLinkPicker from '../study-link/StudyLinkPicker'
import type { StudyLinkValue } from '../study-link/options'
import TopicSidebar from './TopicSidebar'
import WeeklyStudyChart from './WeeklyStudyChart'
import { dragHasFiles } from './noteDrag'
import './notes.css'

export default function NotesPage() {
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
  const [weekNote, setWeekNote] = useState('No study time this week.')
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
        setWeekNote('No study time this week.')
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
      setWeekNote(weekHasStudy(points) || weekHasStudy(previous) ? '' : 'No study time this week.')
    } else if (weekResult.kind === 'unauthenticated') {
      setWeek(emptyWeekPoints())
      setLastWeek(emptyWeekPoints())
    } else {
      setWeek(emptyWeekPoints())
      setLastWeek(emptyWeekPoints())
      setWeekNote('Study time is not available yet.')
    }
    return true
  }

  async function linkNote(id: string, link: StudyLinkValue) {
    if (!ensureStudent()) return
    const result = await updateDocument(id, link)
    if (!result.ok) {
      if (result.kind === 'unauthenticated') {
        await dropToGuestIfConfirmed()
        return
      }
      setBanner(result.message)
      return
    }
    setDocuments((current) => current.map((document) => (document.id === id ? result.data : document)))
    setOpened((current) => (current && current.id === id ? result.data : current))
  }

  const needSignIn = () => setSignIn(true)

  const dropToGuestIfConfirmed = async () => {
    if (await signedOutForCertain(localStorage)) {
      setPrincipal('guest')
      needSignIn()
      return true
    }
    setBanner('The account could not be reached. Your notes were not discarded.')
    return false
  }

  const ensureStudent = () => {
    if (!writesRequireSignIn(principal)) return true
    needSignIn()
    return false
  }

  const onUpload = async (files: File[], topicId: string | null) => {
    if (!ensureStudent()) return
    const checked = partitionUpload(files)
    const target = topicId ?? (filter !== 'all' && filter !== 'uncategorized' ? filter : null)
    if (checked.accepted.length === 0) {
      setFileErrors(checked.rejected)
      return
    }
    const result = await uploadDocuments(
      checked.accepted,
      target,
    )
    if (!result.ok) {
      if (result.kind === 'unauthenticated') {
        await dropToGuestIfConfirmed()
        return
      }
      setFileErrors([...checked.rejected, ...(result.errors ?? [])])
      setBanner(result.kind === 'not_found' ? 'Notes are not available yet, so nothing was uploaded.' : result.message)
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
    if (failed && !failed.ok) setBanner(failed.kind === 'not_found' ? 'That note could not be moved.' : failed.message)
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
      if (result.kind === 'unauthenticated') {
        await dropToGuestIfConfirmed()
        return
      }
      setBanner(result.kind === 'not_found' ? 'Those notes could not be deleted.' : result.message)
      return
    }
    setSelected([])
    setSelecting(false)
    setShareId(null)
    await refresh()
  }

  const topicLabel =
    filter === 'all' ? 'All notes' : filter === 'uncategorized' ? 'Uncategorized' : topics.find((topic) => topic.id === filter)?.name ?? 'Topic'

  const viewing = routeId ? documents.find((document) => document.id === routeId) ?? opened : null
  const deleteCopy = deleteNotesCopy(selected.length)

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
              if (!ensureStudent()) return
              const error = topicNameError(name)
              if (error) return
              void createTopic(name).then(async (result) => {
                if (!result.ok) {
                  if (result.kind === 'unauthenticated') {
                    await dropToGuestIfConfirmed()
                    return
                  }
                  setBanner(result.message)
                  return
                }
                await refresh()
              })
            }}
            onRename={(id, name) => {
              if (!ensureStudent()) return
              void updateTopic(id, { name }).then(async (result) => {
                if (!result.ok) {
                  if (result.kind === 'unauthenticated') {
                    await dropToGuestIfConfirmed()
                    return
                  }
                  setBanner(result.message)
                  return
                }
                await refresh()
              })
            }}
            onLinkTopic={(id, link) => {
              if (!ensureStudent()) return
              void updateTopic(id, link).then(async (result) => {
                if (!result.ok) {
                  if (result.kind === 'unauthenticated') {
                    await dropToGuestIfConfirmed()
                    return
                  }
                  setBanner(result.message)
                  return
                }
                await refresh()
              })
            }}
            onDelete={(topic) => {
              if (!ensureStudent()) return
              void deleteTopic(topic.id).then(async (result) => {
                if (!result.ok) {
                  if (result.kind === 'unauthenticated') {
                    await dropToGuestIfConfirmed()
                    return
                  }
                  setBanner(result.message)
                  return
                }
                if (filter === topic.id) setFilter('all')
                await refresh(filter === topic.id ? 'all' : filterRef.current)
              })
            }}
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
              {principal === 'unknown' ? <p className="notes-status">Loading notes…</p> : null}
              {banner ? (
                <p className="notes-banner" role="status">
                  {banner}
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
              {signedIn && libraryMissing ? (
                <p className="notes-empty">Your notes library is not available yet.</p>
              ) : null}
              {signedIn && !libraryMissing && documents.length === 0 && principal === 'student' ? (
                <p className="notes-empty">No notes yet. Upload a PDF, image, or document to start.</p>
              ) : null}
              {dropping ? <p className="notes-drop">Drop files to upload</p> : null}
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
              secondary={{ label: 'Last week', points: lastWeek }}
              emptyLabel={weekNote}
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
                legend="Link this note"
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
          title="Note not found"
          body="This note is missing, or it belongs to another student."
          confirmLabel="Back to notes"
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

function GuestPanel() {
  return (
    <section className="notes-guest" aria-label="Sign in">
      <p className="kicker">Your library</p>
      <h2>{GUEST_SIGN_IN_COPY}</h2>
      <p>Guests can look around. Uploads, topics, and study time stay on a student account.</p>
      <div className="notes-guest-actions">
        <Link className="button button-solid" to={NOTES_LOGIN_HREF}>
          Log in
        </Link>
        <Link className="button" to={NOTES_SIGNUP_HREF}>
          Sign up
        </Link>
      </div>
    </section>
  )
}

function SignInDialog({ onClose }: { onClose: () => void }) {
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
      aria-labelledby="notes-signin-title"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
    >
      <h2 id="notes-signin-title">{GUEST_SIGN_IN_COPY}</h2>
      <p>There is no guest library on this device.</p>
      <div className="notes-dialog-actions">
        <button type="button" className="button" onClick={onClose}>
          Not now
        </button>
        <Link className="button" to={NOTES_SIGNUP_HREF}>
          Sign up
        </Link>
        <Link className="button button-solid" to={NOTES_LOGIN_HREF}>
          Log in
        </Link>
      </div>
    </dialog>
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
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const media = window.matchMedia(query)
    const apply = () => setMatches(media.matches)
    apply()
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [query])
  return matches
}
