import { useEffect, useRef, useState, type KeyboardEvent } from 'react'

import {
  mayExplicitlyImport,
  ownerForSave,
  readPresence,
  signedOutForCertain,
  viewerFor,
  type CopyOwner,
  type Viewer,
} from '../device'
import { useI18n } from '../i18n'
import {
  discardParkedCopy,
  guestCopies,
  guestItems,
  importGuestItems,
  itemsAfterSync,
  mergePendingItems,
  parkedCopies,
  parkedRows,
  persistCapture,
  persistDelete,
  persistDone,
  persistEdit,
  persistSort,
  retryParkedCreate,
  reviseParkedCreate,
  syncAccountItems,
  type ParkedRow,
} from './actions'
import {
  BRAIN_DUMP_CHANGED,
  BRAIN_DUMP_DRAFT,
  createBrainItem,
  deleteBrainItem,
  listBrainItems,
  postBrainCreate,
  postBrainUpdate,
  updateBrainItem,
} from './client'
import { readDraft, writeAllOwnedItems, writeDraft } from './guestStore'
import {
  BRAIN_VIEWS,
  captureThought,
  deviceSaveNotice,
  draftAfterSuccess,
  parseThoughtText,
  recoverFailedCapture,
  sortThought,
  type BrainItem,
  type Bucket,
  type Mode,
} from './model'

export function useBrainDumpPage() {
  const { t } = useI18n()
  const [phase, setPhase] = useState<'loading' | 'ready'>('loading')
  const [mode, setMode] = useState<Mode>('guest')
  const [guestAccount, setGuestAccount] = useState(false)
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
      setGuestAccount(presence.mode === 'student' && presence.guest === true)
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
          setLoadProblem(listed.status === 401 ? t('brainDump.accountUnreachable') : listed.message)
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
      setStatus(t('brainDump.stillOpening'))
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
        setError(result.message || t('brainDump.captureKept'))
        setStatus('')
        inputRef.current?.focus()
        return
      }
      setItems(result.items)
      const nextDraft = draftAfterSuccess(readDraft(sessionStorage, ownerRef.current), parsed.text)
      if (ownerRef.current) writeDraft(sessionStorage, nextDraft, ownerRef.current)
      setField((current) => (current.trim().length === 0 ? nextDraft : current))
      setStatus(result.where === 'device' ? deviceSaveNotice(mode, userIdRef.current) : t('brainDump.savedInbox'))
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
        setStatus(mode === 'student' ? t('brainDump.savedNotes') : t('brainDump.savedNoteDevice'))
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
      setStatus(result.where === 'device' ? deviceSaveNotice(mode, userIdRef.current) : t('brainDump.saved'))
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
      setStatus(t('brainDump.deleted'))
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
        setError(t('brainDump.importPartialStorage'))
      } else if (result.failed.length > 0) {
        setError(t('brainDump.importPartial'))
      } else {
        setStatus(t('brainDump.importDone'))
      }
    } finally {
      importing.current = false
    }
  }

  const onDiscardParked = (id: string) => {
    if (!discardParkedCopy(localStorage, userIdRef.current, id)) {
      setError(t('brainDump.storeFailed'))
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
    setStatus(t('brainDump.saved'))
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

  return {
    phase,
    mode,
    guestAccount,
    items,
    bucket,
    setBucket,
    field,
    error,
    status,
    held,
    setHeld,
    guestCount,
    choiceCount,
    rows,
    parkEditId,
    setParkEditId,
    parkEditText,
    setParkEditText,
    editingId,
    setEditingId,
    editingText,
    setEditingText,
    confirmId,
    setConfirmId,
    pending,
    toast,
    now,
    loadProblem,
    inputRef,
    onField,
    onCapture,
    onSort,
    onEdit,
    onDone,
    onDelete,
    onImport,
    onDiscardParked,
    onRetryParked,
    onSaveParked,
    onTabKey,
  }
}
