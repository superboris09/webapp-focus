import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useI18n } from '../i18n'
import { readPresence } from '../device'
import { useFocusTimer } from '../focus/FocusTimerProvider'
import { showBackgroundNotice } from '../transition/notify'
import { persistCapture, persistDone, persistSort } from './actions'
import {
  BRAIN_DUMP_CHANGED,
  createBrainItem,
  listBrainItems,
  notifyBrainDumpChanged,
  updateBrainItem,
} from './client'
import {
  markReminderShown,
  pendingBrainItems,
  reminderAlreadyShown,
  shouldShowBrainDumpCorner,
  shouldShowBrainDumpReminder,
  workSessionJustFinished,
} from './corner'
import { parseThoughtText, type BrainItem } from './model'

export function useBrainDumpCorner() {
  const { t } = useI18n()
  const { pathname } = useLocation()
  const timer = useFocusTimer()
  const [signedIn, setSignedIn] = useState(false)
  const [userId, setUserId] = useState<string | null>(null)
  const [items, setItems] = useState<BrainItem[]>([])
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [reminderOpen, setReminderOpen] = useState(false)
  const [sessionStartedAt, setSessionStartedAt] = useState('')
  const previousPhase = useRef(timer.phase)
  const handledRuns = useRef(new Set<string>())
  const itemsRef = useRef(items)
  const userIdRef = useRef(userId)
  const startedAtRef = useRef(timer.startedAt)
  const inputRef = useRef<HTMLInputElement>(null)
  itemsRef.current = items
  userIdRef.current = userId
  startedAtRef.current = timer.startedAt || sessionStartedAt

  const visible = shouldShowBrainDumpCorner(pathname, signedIn)
  const pending = pendingBrainItems(items)

  const refresh = useCallback(async () => {
    const presence = await readPresence(localStorage)
    if (presence.mode !== 'student' || !presence.userId) {
      setSignedIn(false)
      setUserId(null)
      setItems([])
      setOpen(false)
      setReminderOpen(false)
      return
    }
    setSignedIn(true)
    setUserId(presence.userId)
    const listed = await listBrainItems()
    if (listed.ok) {
      setItems(listed.items)
      return
    }
    if (listed.status === 401) {
      setSignedIn(false)
      setUserId(null)
      setItems([])
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [pathname, refresh])

  useEffect(() => {
    const onChanged = () => {
      void refresh()
    }
    window.addEventListener(BRAIN_DUMP_CHANGED, onChanged)
    window.addEventListener('focus', onChanged)
    return () => {
      window.removeEventListener(BRAIN_DUMP_CHANGED, onChanged)
      window.removeEventListener('focus', onChanged)
    }
  }, [refresh])

  useEffect(() => {
    if (timer.phase === 'running' && timer.mode === 'work' && timer.startedAt) {
      setSessionStartedAt(timer.startedAt)
    }
  }, [timer.mode, timer.phase, timer.startedAt])

  useEffect(() => {
    if (!open) return
    inputRef.current?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  useEffect(() => {
    const previous = previousPhase.current
    previousPhase.current = timer.phase
    const justFinished = workSessionJustFinished({
      previousPhase: previous,
      phase: timer.phase,
      mode: timer.mode,
    })
    if (!justFinished) return
    const runId = timer.runId
    if (!runId || handledRuns.current.has(runId) || reminderAlreadyShown(sessionStorage, runId)) return
    handledRuns.current.add(runId)
    markReminderShown(sessionStorage, runId)
    void (async () => {
      const presence = await readPresence(localStorage)
      if (presence.mode !== 'student' || !presence.userId) return
      setSignedIn(true)
      setUserId(presence.userId)
      const listed = await listBrainItems()
      const nextItems = listed.ok ? listed.items : itemsRef.current
      if (listed.ok) setItems(listed.items)
      const waiting = pendingBrainItems(nextItems)
      if (
        !shouldShowBrainDumpReminder({
          justFinished: true,
          runId,
          alreadyShown: false,
          pendingCount: waiting.length,
        })
      ) {
        return
      }
      setReminderOpen(true)
      showBackgroundNotice(`brain-dump-${runId}`, t('brainDump.reminderNotice'))
    })()
  }, [t, timer.mode, timer.phase, timer.runId])

  const onAdd = async (typed: string) => {
    if (saving) return
    const parsed = parseThoughtText(typed)
    if (!parsed.ok) {
      setError(parsed.message)
      setStatus('')
      return
    }
    setSaving(true)
    setError('')
    try {
      const result = await persistCapture({
        mode: 'student',
        userId: userIdRef.current,
        items,
        text: typed,
        now: new Date().toISOString(),
        id: crypto.randomUUID(),
        storage: localStorage,
        create: createBrainItem,
      })
      if (!result.ok) {
        setError(result.message || t('brainDump.captureKept'))
        return
      }
      setItems(result.items)
      setText('')
      setStatus(t('brainDump.savedInbox'))
      notifyBrainDumpChanged()
      inputRef.current?.focus()
    } finally {
      setSaving(false)
    }
  }

  const onComplete = async (item: BrainItem) => {
    if (busyId) return
    setBusyId(item.id)
    setError('')
    const now = new Date().toISOString()
    try {
      if (item.bucket === 'task') {
        const result = await persistDone({
          mode: 'student',
          userId: userIdRef.current,
          items,
          id: item.id,
          done: true,
          now,
          storage: localStorage,
          update: updateBrainItem,
        })
        if (!result.ok) {
          setError(result.message)
          return
        }
        setItems(result.items)
      } else {
        const asTask = await persistSort({
          mode: 'student',
          userId: userIdRef.current,
          items,
          id: item.id,
          bucket: 'task',
          now,
          storage: localStorage,
          update: updateBrainItem,
        })
        if (!asTask.ok) {
          setError(asTask.message)
          return
        }
        const done = await persistDone({
          mode: 'student',
          userId: userIdRef.current,
          items: asTask.items,
          id: item.id,
          done: true,
          now,
          storage: localStorage,
          update: updateBrainItem,
        })
        if (!done.ok) {
          setItems(asTask.items)
          setError(done.message)
          return
        }
        setItems(done.items)
      }
      notifyBrainDumpChanged()
    } finally {
      setBusyId(null)
    }
  }

  const onDismiss = async (item: BrainItem) => {
    if (busyId) return
    setBusyId(item.id)
    setError('')
    try {
      const result = await persistSort({
        mode: 'student',
        userId: userIdRef.current,
        items,
        id: item.id,
        bucket: 'discarded',
        now: new Date().toISOString(),
        storage: localStorage,
        update: updateBrainItem,
      })
      if (!result.ok) {
        setError(result.message)
        return
      }
      setItems(result.items)
      notifyBrainDumpChanged()
    } finally {
      setBusyId(null)
    }
  }

  const closeReminder = () => setReminderOpen(false)

  const toggleOpen = () => {
    setOpen((current) => !current)
    setError('')
    setStatus('')
    if (!open) void refresh()
  }

  return {
    visible,
    pending,
    open,
    setOpen,
    text,
    setText,
    error,
    status,
    busyId,
    saving,
    reminderOpen,
    inputRef,
    startedAt: startedAtRef.current,
    onAdd,
    onComplete,
    onDismiss,
    closeReminder,
    toggleOpen,
  }
}
