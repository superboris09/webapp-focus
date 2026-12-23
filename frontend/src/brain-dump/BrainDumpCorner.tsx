import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { mapUserFacingMessage, useI18n } from '../i18n'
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
  capturedDuringSession,
  markReminderShown,
  pendingBrainItems,
  reminderAlreadyShown,
  shouldShowBrainDumpCorner,
  shouldShowBrainDumpReminder,
  workSessionJustFinished,
} from './corner'
import { parseThoughtText, type BrainItem } from './model'
import './brainDump.css'

export default function BrainDumpCorner() {
  const { t } = useI18n()
  const { pathname } = useLocation()
  const timer = useFocusTimer()
  const titleId = useId()
  const reminderTitleId = useId()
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
  const signedInRef = useRef(signedIn)
  const userIdRef = useRef(userId)
  const startedAtRef = useRef(timer.startedAt)
  const inputRef = useRef<HTMLInputElement>(null)
  itemsRef.current = items
  signedInRef.current = signedIn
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

  if (!visible && !reminderOpen) return null

  const startedAt = startedAtRef.current

  return (
    <>
      {visible ? (
        <div className="brain-dump-corner" data-testid="brain-dump-corner">
          {open ? (
            <section
              className="brain-dump-popover"
              role="dialog"
              aria-modal="false"
              aria-labelledby={titleId}
              data-testid="brain-dump-popover"
            >
              <div className="brain-dump-popover-head">
                <h2 id={titleId}>{t('brainDump.cornerTitle')}</h2>
                <button type="button" className="button" onClick={() => setOpen(false)}>
                  {t('brainDump.close')}
                </button>
              </div>
              <form
                className="brain-dump-popover-form"
                onSubmit={(event: FormEvent<HTMLFormElement>) => {
                  event.preventDefault()
                  void onAdd(text)
                }}
              >
                <label className="sr-only" htmlFor="brain-dump-corner-input">
                  {t('brainDump.cornerInputLabel')}
                </label>
                <input
                  id="brain-dump-corner-input"
                  ref={inputRef}
                  value={text}
                  placeholder={t('brainDump.cornerPlaceholder')}
                  autoComplete="off"
                  onChange={(event) => setText(event.target.value)}
                />
                <button type="submit" className="button button-solid" disabled={saving}>
                  {t('brainDump.cornerAdd')}
                </button>
              </form>
              {error ? (
                <p className="brain-dump-alert" role="alert">
                  {mapUserFacingMessage(error)}
                </p>
              ) : null}
              {status ? (
                <p className="brain-dump-note" role="status">
                  {status}
                </p>
              ) : null}
              {pending.length === 0 ? (
                <p className="brain-dump-popover-empty">{t('brainDump.cornerEmpty')}</p>
              ) : (
                <ul className="brain-dump-popover-list">
                  {pending.map((item) => (
                    <li key={item.id}>
                      <p className="brain-dump-text">{item.text}</p>
                      <div className="brain-dump-popover-actions">
                        <button
                          type="button"
                          className="button"
                          disabled={busyId === item.id}
                          onClick={() => void onComplete(item)}
                        >
                          {t('brainDump.cornerDone')}
                        </button>
                        <button
                          type="button"
                          className="button"
                          disabled={busyId === item.id}
                          onClick={() => void onDismiss(item)}
                        >
                          {t('brainDump.discard')}
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              <Link className="text-link" to="/brain-dump" onClick={() => setOpen(false)}>
                {t('brainDump.cornerOpenPage')}
              </Link>
            </section>
          ) : null}
          <button
            type="button"
            className="brain-dump-fab"
            data-testid="brain-dump-fab"
            aria-expanded={open}
            aria-label={
              pending.length > 0
                ? t('brainDump.cornerOpenWaiting', { count: pending.length })
                : t('brainDump.cornerOpen')
            }
            title={t('brainDump.cornerOpen')}
            onClick={() => {
              setOpen((current) => !current)
              setError('')
              setStatus('')
              if (!open) void refresh()
            }}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path
                d="M5 6.5A2.5 2.5 0 0 1 7.5 4h9A2.5 2.5 0 0 1 19 6.5v6A2.5 2.5 0 0 1 16.5 15H11l-4 3.2V15H7.5A2.5 2.5 0 0 1 5 12.5z"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinejoin="round"
              />
            </svg>
            {pending.length > 0 ? (
              <span className="brain-dump-fab-badge" aria-hidden="true">
                {pending.length > 9 ? '9+' : pending.length}
              </span>
            ) : null}
          </button>
        </div>
      ) : null}
      {reminderOpen ? (
        <div className="brain-dump-overlay brain-dump-reminder-overlay" data-testid="brain-dump-reminder">
          <div
            className="brain-dump-dialog brain-dump-reminder"
            role="dialog"
            aria-modal="true"
            aria-labelledby={reminderTitleId}
          >
            <h2 id={reminderTitleId}>{t('brainDump.reminderTitle')}</h2>
            <p>{t('brainDump.reminderLead')}</p>
            {error ? (
              <p className="brain-dump-alert" role="alert">
                {mapUserFacingMessage(error)}
              </p>
            ) : null}
            <ul className="brain-dump-popover-list">
              {pending.map((item) => (
                <li
                  key={item.id}
                  className={capturedDuringSession(item, startedAt) ? 'is-this-session' : undefined}
                >
                  {capturedDuringSession(item, startedAt) ? (
                    <p className="brain-dump-session-flag">{t('brainDump.reminderThisSession')}</p>
                  ) : null}
                  <p className="brain-dump-text">{item.text}</p>
                  <div className="brain-dump-popover-actions">
                    <button
                      type="button"
                      className="button"
                      disabled={busyId === item.id}
                      onClick={() => void onComplete(item)}
                    >
                      {t('brainDump.cornerDone')}
                    </button>
                    <button
                      type="button"
                      className="button"
                      disabled={busyId === item.id}
                      onClick={() => void onDismiss(item)}
                    >
                      {t('brainDump.discard')}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
            <div className="brain-dump-dialog-actions">
              <button type="button" className="button button-solid" onClick={closeReminder}>
                {t('brainDump.reminderKeep')}
              </button>
              <button type="button" className="button" onClick={closeReminder}>
                {t('brainDump.close')}
              </button>
              <Link className="text-link" to="/brain-dump" onClick={closeReminder}>
                {t('brainDump.cornerOpenPage')}
              </Link>
            </div>
          </div>
        </div>
      ) : null}
    </>
  )
}
