import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Link } from 'react-router-dom'
import { returnQuery } from '../identity/returnPath'
import SiteFooter from '../shell/SiteFooter'
import SiteHeader from '../shell/SiteHeader'
import { mayExplicitlyImport, ownerForSave, readPresence, signedOutForCertain, viewerFor, type CopyOwner, type Viewer } from '../device'
import { discardParkedCopy, guestCopies, guestItems, importGuestItems, itemsAfterSync, mergePendingItems, parkedCopies, parkedRows, persistCapture, persistDelete, persistDone, persistEdit, persistSort, retryParkedCreate, reviseParkedCreate, syncAccountItems, type ParkedRow } from './actions'
import {
  createBrainItem,
  deleteBrainItem,
  listBrainItems,
  postBrainCreate,
  postBrainUpdate,
  updateBrainItem,
  BRAIN_DUMP_CHANGED,
  BRAIN_DUMP_DRAFT,
} from './client'
import { readDraft, writeAllOwnedItems, writeDraft } from './guestStore'
import {
  BRAIN_VIEWS,
  CAPTURE_KEPT,
  deviceSaveNotice,
  captureThought,
  draftAfterSuccess,
  emptyCopy,
  itemsInBucket,
  parseThoughtText,
  recoverFailedCapture,
  relativeTime,
  sortThought,
  storageLabel,
  type BrainItem,
  type Bucket,
  type Mode,
} from './model'
import './brainDump.css'

export default function BrainDumpPage() {
  const [phase, setPhase] = useState<'loading' | 'ready'>('loading')
  const [mode, setMode] = useState<Mode>('guest')
  const [items, setItems] = useState<BrainItem[]>([])
  const [bucket, setBucket] = useState<Bucket>('inbox')
  const [field, setField] = useState('')
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [held, setHeld] = useState<string | null>(null)
  const [guestCount, setGuestCount] = useState(0)
  const [choiceCount, setChoiceCount] = useState(0)
  const [rows, setRows] = useState<ParkedRow[]>([])
  const [parkEditId, setParkEditId] = useState<string | null>(null)
  const [parkEditText, setParkEditText] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingText, setEditingText] = useState('')
  const [confirmId, setConfirmId] = useState<string | null>(null)
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set())
  const [toast, setToast] = useState<{ id: string; label: string } | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [revision, setRevision] = useState(0)
  const [loadProblem, setLoadProblem] = useState('')
  const showParked = (viewer: Viewer) => {
    const copies = parkedCopies(localStorage, viewer)
    setRows(parkedRows(copies))
    setChoiceCount(copies.length)
  }
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const fieldRef = useRef('')
  const saving = useRef(false)
  const importing = useRef(false)
  const userIdRef = useRef<string | null>(null)
  const ownerRef = useRef<CopyOwner | null>(null)
  const focusedOnce = useRef(false)
  fieldRef.current = field

  useEffect(() => {
    setField('')
  }, [])

  useEffect(() => {
    let active = true
    void (async () => {
      const presence = await readPresence(localStorage)
      if (!active) return
      userIdRef.current = presence.userId
      const nextMode = presence.mode
      ownerRef.current = ownerForSave(nextMode, presence.userId)
      setField(readDraft(sessionStorage, ownerRef.current))
      const viewer = viewerFor(presence)
      const local = guestItems(localStorage, viewer)
      if (nextMode === 'student' && presence.userId) {
        const listed = await listBrainItems()
        if (!active) return
        if (listed.ok) {
          const synced = await syncAccountItems({
            storage: localStorage,
            userId: presence.userId,
            server: listed.items,
            now: Date.now(),
            newId: () => crypto.randomUUID(),
            create: (item) =>
              postBrainCreate({
                id: item.id,
                text: item.text,
                bucket: item.bucket,
                done: item.bucket === 'task' && item.done,
                createdAt: item.createdAt,
                ...(item.bucket === 'discarded' && item.discardedFrom ? { discardedFrom: item.discardedFrom } : {}),
              }),
            update: (item) => postBrainUpdate(item.id, { text: item.text, bucket: item.bucket, done: item.done }),
          })
          if (!active) return
          const fresh = await itemsAfterSync(listed.items, synced.savedIds, async () => {
            const again = await listBrainItems()
            return again.ok ? { ok: true as const, items: again.items } : { ok: false as const }
          })
          if (!active) return
          setMode('student')
          setItems(mergePendingItems(fresh, synced.pending))
          setGuestCount(guestCopies(localStorage).filter((copy) => mayExplicitlyImport(copy.owner)).length)
          showParked(viewer)
          setLoadProblem('')
        } else if (listed.status === 401 && (await signedOutForCertain(localStorage))) {
          userIdRef.current = null
          ownerRef.current = ownerForSave('guest', null)
          setMode('guest')
          setItems(guestItems(localStorage, 'guest'))
          setGuestCount(0)
          showParked('guest')
        } else {
          setMode('offline')
          setItems(local)
          setGuestCount(0)
          showParked(viewer)
          setLoadProblem(
            listed.status === 401
              ? 'The account could not be reached. Your thoughts are still on this page.'
              : listed.message,
          )
        }
      } else {
        setMode(nextMode)
        setItems(local)
        setGuestCount(0)
        showParked(viewer)
      }
      if (active) setPhase('ready')
    })()
    return () => {
      active = false
    }
  }, [revision])

  useEffect(() => {
    const onDraft = () => setField(readDraft(sessionStorage, ownerRef.current))
    const onChanged = () => {
      setField(readDraft(sessionStorage, ownerRef.current))
      setRevision((value) => value + 1)
    }
    window.addEventListener(BRAIN_DUMP_DRAFT, onDraft)
    window.addEventListener(BRAIN_DUMP_CHANGED, onChanged)
    return () => {
      window.removeEventListener(BRAIN_DUMP_DRAFT, onDraft)
      window.removeEventListener(BRAIN_DUMP_CHANGED, onChanged)
    }
  }, [])

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), 8000)
    return () => window.clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    if (phase !== 'ready' || focusedOnce.current) return
    focusedOnce.current = true
    inputRef.current?.focus()
  }, [phase])

  const onField = (value: string) => {
    fieldRef.current = value
    setField(value)
    if (ownerRef.current) writeDraft(sessionStorage, value, ownerRef.current)
  }

  const lock = (id: string) => {
    setPending((current) => new Set(current).add(id))
  }

  const unlock = (id: string) => {
    setPending((current) => {
      const next = new Set(current)
      next.delete(id)
      return next
    })
  }

  const onCapture = async (typed: string) => {
    if (saving.current) return
    if (phase !== 'ready') {
      setStatus('One moment, still opening your inbox.')
      return
    }
    const parsed = parseThoughtText(typed)
    if (!parsed.ok) {
      setError(parsed.message)
      setStatus('')
      return
    }
    const id = crypto.randomUUID()
    const nowIso = new Date().toISOString()
    const optimistic = captureThought(items, typed, nowIso, id)
    if (!optimistic.ok) return
    saving.current = true
    setError('')
    setHeld(null)
    setItems(optimistic.items)
    fieldRef.current = ''
    setField('')
    inputRef.current?.focus()
    try {
      const result = await persistCapture({
        mode,
        items,
        text: typed,
        now: nowIso,
        id,
        storage: localStorage,
        userId: userIdRef.current,
        create: createBrainItem,
      })
      if (!result.ok) {
        setItems(items)
        const recovered = recoverFailedCapture(fieldRef.current, parsed.text)
        fieldRef.current = recovered.field
        setField(recovered.field)
        setHeld(recovered.held)
        if (ownerRef.current) writeDraft(sessionStorage, recovered.field, ownerRef.current)
        setError(result.message || CAPTURE_KEPT)
        setStatus('')
        inputRef.current?.focus()
        return
      }
      setItems(result.items)
      const nextDraft = draftAfterSuccess(readDraft(sessionStorage, ownerRef.current), parsed.text)
      if (ownerRef.current) writeDraft(sessionStorage, nextDraft, ownerRef.current)
      setField((current) => (current.trim().length === 0 ? nextDraft : current))
      setStatus(result.where === 'device' ? deviceSaveNotice(mode, userIdRef.current) : 'Saved to your inbox.')
      inputRef.current?.focus()
    } finally {
      saving.current = false
    }
  }

  const onSort = async (id: string, nextBucket: Bucket) => {
    if (pending.has(id)) return
    lock(id)
    setError('')
    const nowIso = new Date().toISOString()
    const optimistic = sortThought(items, id, nextBucket, nowIso)
    if (optimistic.ok) setItems(optimistic.items)
    try {
      const result = await persistSort({
        mode,
        items,
        id,
        bucket: nextBucket,
        now: nowIso,
        storage: localStorage,
        userId: userIdRef.current,
        update: updateBrainItem,
      })
      if (!result.ok) {
        setItems(items)
        setError(result.message)
        setStatus('')
        return
      }
      setItems(result.items)
      setEditingId(null)
      setConfirmId(null)
      if (nextBucket === 'discarded') {
        setToast({ id, label: result.previous.text })
        setStatus('')
      } else if (nextBucket === 'note') {
        setToast(null)
        setStatus(mode === 'student' ? 'Saved to Notes.' : 'Saved as a note on this device.')
      } else {
        setToast(null)
      }
    } finally {
      unlock(id)
    }
  }

  const onEdit = async (id: string) => {
    if (pending.has(id)) return
    lock(id)
    setError('')
    const nowIso = new Date().toISOString()
    try {
      const result = await persistEdit({
        mode,
        items,
        id,
        text: editingText,
        now: nowIso,
        storage: localStorage,
        userId: userIdRef.current,
        update: updateBrainItem,
      })
      if (!result.ok) {
        setItems(items)
        setError(result.message)
        return
      }
      setItems(result.items)
      setEditingId(null)
      setStatus(result.where === 'device' ? deviceSaveNotice(mode, userIdRef.current) : 'Saved.')
    } finally {
      unlock(id)
    }
  }

  const onDone = async (id: string, done: boolean) => {
    if (pending.has(id)) return
    lock(id)
    setError('')
    const nowIso = new Date().toISOString()
    try {
      const result = await persistDone({
        mode,
        items,
        id,
        done,
        now: nowIso,
        storage: localStorage,
        userId: userIdRef.current,
        update: updateBrainItem,
      })
      if (!result.ok) {
        setItems(items)
        setError(result.message)
        return
      }
      setItems(result.items)
    } finally {
      unlock(id)
    }
  }

  const onDelete = async (id: string) => {
    if (pending.has(id)) return
    lock(id)
    setError('')
    try {
      const result = await persistDelete({
        mode,
        items,
        id,
        storage: localStorage,
        userId: userIdRef.current,
        remove: deleteBrainItem,
      })
      if (!result.ok) {
        setItems(items)
        setError(result.message)
        return
      }
      setItems(result.items)
      setConfirmId(null)
      setToast(null)
      setStatus('Deleted.')
    } finally {
      unlock(id)
    }
  }

  const onImport = async () => {
    if (importing.current) return
    importing.current = true
    setError('')
    try {
      const local = guestCopies(localStorage)
      const result = await importGuestItems(local, createBrainItem)
      const failedIds = new Set(result.failed.map((item) => item.id))
      const kept = local.filter((copy) => !mayExplicitlyImport(copy.owner) || failedIds.has(copy.item.id))
      const written = writeAllOwnedItems(localStorage, kept).ok
      const listed = await listBrainItems()
      if (listed.ok) setItems(listed.items)
      setGuestCount(result.failed.length)
      if (!written) {
        setError('Brought some thoughts into your account, but this browser could not update the on-device copy.')
      } else if (result.failed.length > 0) {
        setError('Some thoughts could not be brought in. They are still saved only on this device.')
      } else {
        setStatus('Those thoughts are now on your account.')
      }
    } finally {
      importing.current = false
    }
  }

  const onDiscardParked = (id: string) => {
    if (!discardParkedCopy(localStorage, userIdRef.current, id)) {
      setError('This browser could not store that thought. It is still in the box.')
      return
    }
    setError('')
    showParked(viewerFor({ userId: userIdRef.current }))
    setParkEditId((current) => (current === id ? null : current))
  }

  const onRetryParked = async (id: string) => {
    setError('')
    const result = await retryParkedCreate(localStorage, userIdRef.current, id, (item) =>
      postBrainCreate({
        id: item.id,
        text: item.text,
        bucket: item.bucket,
        done: item.bucket === 'task' && item.done,
        createdAt: item.createdAt,
        ...(item.bucket === 'discarded' && item.discardedFrom ? { discardedFrom: item.discardedFrom } : {}),
      }),
    )
    showParked(viewerFor({ userId: userIdRef.current }))
    if (!result.ok) {
      setError(result.message)
      return
    }
    setStatus('Saved.')
    if (mode === 'student') {
      const listed = await listBrainItems()
      if (listed.ok) setItems((current) => mergePendingItems(listed.items, current.filter((item) => item.id !== id)))
    }
  }

  const onSaveParked = async (id: string) => {
    const revised = reviseParkedCreate(localStorage, userIdRef.current, id, parkEditText)
    if (!revised.ok) {
      setError(revised.message)
      return
    }
    await onRetryParked(id)
    setParkEditId((current) => (current === id ? null : current))
  }

  const onTabKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const current = BRAIN_VIEWS.findIndex((view) => view.id === bucket)
    let next = current
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (current + 1) % BRAIN_VIEWS.length
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (current - 1 + BRAIN_VIEWS.length) % BRAIN_VIEWS.length
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = BRAIN_VIEWS.length - 1
    else return
    event.preventDefault()
    const view = BRAIN_VIEWS[next]
    if (!view) return
    setBucket(view.id)
    document.getElementById(`brain-tab-${view.id}`)?.focus()
  }

  const visible = itemsInBucket(items, bucket)
  const empty = emptyCopy(bucket)
  const signIn = `/login${returnQuery('/brain-dump')}`

  return (
    <>
      <SiteHeader />
      <main className="brain-dump">
        <p className="kicker">Brain dump</p>
        <h1>Inbox</h1>
        <p className="brain-dump-lead">Throw a thought out of your head. Sort it when you have time.</p>
        {mode === 'student' ? (
          <p className="brain-dump-note">{storageLabel(mode)}</p>
        ) : (
          <p className="brain-dump-note">
            {storageLabel(mode)} <Link to={signIn}>Sign in</Link> to keep thoughts with your account.
          </p>
        )}
        {choiceCount > 0 ? (
          <div className="brain-dump-note">
            <p>{choiceCount === 1 ? '1 thought needs a choice.' : `${choiceCount} thoughts need a choice.`}</p>
            <ul className="brain-dump-list">
              {rows.map((row) => (
                <li key={row.id}>
                  <article className="brain-dump-card">
                    {parkEditId === row.id ? (
                      <form
                        className="brain-dump-edit"
                        onSubmit={(event) => {
                          event.preventDefault()
                          void onSaveParked(row.id)
                        }}
                      >
                        <label htmlFor={`park-edit-${row.id}`}>Edit thought</label>
                        <textarea
                          id={`park-edit-${row.id}`}
                          rows={3}
                          value={parkEditText}
                          autoFocus
                          onChange={(event) => setParkEditText(event.target.value)}
                        />
                        <div className="brain-dump-edit-actions">
                          <button type="submit" className="button button-solid">
                            Save
                          </button>
                          <button type="button" className="button" onClick={() => setParkEditId(null)}>
                            Cancel
                          </button>
                        </div>
                      </form>
                    ) : (
                      <>
                        {row.accountText !== null ? <p className="brain-dump-text">On your account: {row.accountText}</p> : null}
                        <p className="brain-dump-text">{row.accountText !== null ? `On this device: ${row.deviceText}` : row.deviceText}</p>
                        <div className="brain-dump-actions">
                          {row.canRetry ? (
                            <button type="button" className="button" onClick={() => void onRetryParked(row.id)}>
                              Retry
                            </button>
                          ) : null}
                          {row.canRetry ? (
                            <button
                              type="button"
                              className="button"
                              onClick={() => {
                                setParkEditId(row.id)
                                setParkEditText(row.deviceText)
                              }}
                            >
                              Edit
                            </button>
                          ) : null}
                          <button type="button" className="button" onClick={() => onDiscardParked(row.id)}>
                            Discard
                          </button>
                        </div>
                      </>
                    )}
                  </article>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {mode === 'student' && guestCount > 0 ? (
          <div className="brain-dump-banner">
            <p>There are thoughts saved only on this device.</p>
            <button type="button" className="button button-solid" onClick={() => void onImport()}>
              Bring them into my account
            </button>
          </div>
        ) : null}
        {loadProblem ? (
          <p className="brain-dump-alert" role="alert">
            {loadProblem}
          </p>
        ) : null}
        {error ? (
          <p className="brain-dump-alert" role="alert">
            {error}
          </p>
        ) : null}
        {held ? (
          <div className="brain-dump-held">
            <p>{held}</p>
            <button
              type="button"
              className="button"
              onClick={() => {
                onField(held)
                setHeld(null)
                inputRef.current?.focus()
              }}
            >
              Put it back in the box
            </button>
          </div>
        ) : null}
        {status ? (
          <p className="brain-dump-note" role="status">
            {status}
          </p>
        ) : null}

        <form
          className="brain-dump-capture"
          onSubmit={(event: FormEvent<HTMLFormElement>) => {
            event.preventDefault()
            void onCapture(field)
          }}
        >
          <label htmlFor="brain-dump-capture">Throw a thought in</label>
          <textarea
            id="brain-dump-capture"
            ref={inputRef}
            rows={2}
            value={field}
            placeholder="Type a thought, then press Enter"
            aria-keyshortcuts="Shift+B"
            aria-describedby="brain-dump-hint"
            onChange={(event) => onField(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault()
                void onCapture(field)
              }
            }}
          />
          <p id="brain-dump-hint" className="brain-dump-hint">
            Press Enter to save. Shift+Enter starts a new line. Press Shift+B anywhere else, including during the timer.
          </p>
          <button type="submit" className="button button-solid">
            Save thought
          </button>
        </form>

        {phase === 'loading' ? (
          <p role="status">Loading your thoughts…</p>
        ) : (
          <>
            <div className="brain-dump-tabs" role="tablist" aria-label="Brain dump" onKeyDown={onTabKey}>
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
                    onClick={() => setBucket(view.id)}
                  >
                    {view.label}
                    <span className="brain-dump-count">{count}</span>
                  </button>
                )
              })}
            </div>
            <div className="brain-dump-panel" role="tabpanel" id="brain-dump-panel" aria-labelledby={`brain-tab-${bucket}`}>
              {bucket === 'note' ? (
                <p className="brain-dump-view-note">
                  {mode === 'student'
                    ? 'Each of these is also a note in your Notes library.'
                    : 'These stay on this device until you sign in. Then you can bring them into Notes.'}
                </p>
              ) : null}
              {visible.length === 0 && !loadProblem && mode !== 'offline' ? (
                <div className="brain-dump-empty">
                  <h2>{empty.title}</h2>
                  <p>{empty.detail}</p>
                </div>
              ) : visible.length === 0 && !loadProblem ? (
                <div className="brain-dump-empty">
                  <h2>Your inbox could not be opened</h2>
                  <p>{storageLabel('offline')}</p>
                </div>
              ) : visible.length > 0 ? (
                <ul className="brain-dump-list">
                  {visible.map((item) => (
                    <li key={item.id}>
                      <article className="brain-dump-card" aria-busy={pending.has(item.id) || undefined}>
                        {editingId === item.id ? (
                          <form
                            className="brain-dump-edit"
                            onSubmit={(event) => {
                              event.preventDefault()
                              void onEdit(item.id)
                            }}
                          >
                            <label htmlFor={`edit-${item.id}`}>Edit thought</label>
                            <textarea
                              id={`edit-${item.id}`}
                              rows={3}
                              value={editingText}
                              autoFocus
                              onChange={(event) => setEditingText(event.target.value)}
                              onKeyDown={(event) => {
                                if (event.key === 'Escape') {
                                  event.preventDefault()
                                  setEditingId(null)
                                }
                                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                                  event.preventDefault()
                                  void onEdit(item.id)
                                }
                              }}
                            />
                            <div className="brain-dump-edit-actions">
                              <button type="submit" className="button button-solid">
                                Save
                              </button>
                              <button type="button" className="button" onClick={() => setEditingId(null)}>
                                Cancel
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
                                  onChange={(event) => void onDone(item.id, event.target.checked)}
                                />
                                <span className="sr-only">{item.done ? `Mark not done: ${item.text}` : `Mark done: ${item.text}`}</span>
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
                        {editingId === item.id ? null : confirmId === item.id ? (
                          <div className="brain-dump-actions" role="group" aria-label="Delete this thought forever?">
                            <button type="button" className="button button-solid" onClick={() => void onDelete(item.id)}>
                              Delete forever
                            </button>
                            <button type="button" className="button" onClick={() => setConfirmId(null)}>
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="brain-dump-actions">
                            {item.bucket !== 'task' ? (
                              <button type="button" className="button" onClick={() => void onSort(item.id, 'task')}>
                                Make a task
                              </button>
                            ) : (
                              <button type="button" className="button" onClick={() => void onSort(item.id, 'inbox')}>
                                Move to inbox
                              </button>
                            )}
                            {item.bucket !== 'note' ? (
                              <button type="button" className="button" onClick={() => void onSort(item.id, 'note')}>
                                Save as note
                              </button>
                            ) : null}
                            {item.noteDocumentId && mode === 'student' ? (
                              <Link className="text-link" to={`/notes/d/${item.noteDocumentId}`}>
                                Open in Notes
                              </Link>
                            ) : null}
                            {item.bucket === 'discarded' ? (
                              <button
                                type="button"
                                className="button"
                                onClick={() => void onSort(item.id, item.discardedFrom ?? 'inbox')}
                              >
                                Restore
                              </button>
                            ) : (
                              <button type="button" className="button" onClick={() => void onSort(item.id, 'discarded')}>
                                Discard
                              </button>
                            )}
                            <button
                              type="button"
                              className="button"
                              onClick={() => {
                                setEditingId(item.id)
                                setEditingText(item.text)
                                setConfirmId(null)
                              }}
                            >
                              Edit
                            </button>
                            {item.bucket === 'discarded' ? (
                              <button type="button" className="button" onClick={() => setConfirmId(item.id)}>
                                Delete forever
                              </button>
                            ) : null}
                          </div>
                        )}
                      </article>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </>
        )}
      </main>
      {toast ? (
        <div className="brain-dump-toast" role="status">
          <p>
            Discarded. <span className="sr-only">{toast.label} is in Trash.</span>
          </p>
          <button type="button" className="button" onClick={() => void onSort(toast.id, items.find((item) => item.id === toast.id)?.discardedFrom ?? 'inbox')}>
            Undo
          </button>
        </div>
      ) : null}
      <SiteFooter />
    </>
  )
}
