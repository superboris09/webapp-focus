import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent as ReactKey } from 'react'
import { Link } from 'react-router-dom'
import { mapUserFacingMessage, useI18n } from '../i18n'
import { ownerForSave, readPresence, viewerFor, type CopyOwner } from '../device'
import { guestItems, persistCapture } from './actions'
import { createBrainItem, notifyBrainDumpChanged, notifyBrainDumpDraft } from './client'
import { readDraft, writeDraft } from './guestStore'
import { draftAfterSuccess, parseThoughtText, storageLabel, type Mode } from './model'
import { isBrainDumpShortcut, shortcutFromEvent } from './shortcut'
import './brainDump.css'

const FOCUSABLE = 'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled])'

export default function QuickCapture() {
  const { t } = useI18n()
  const titleId = useId()
  const hintId = useId()
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [mode, setMode] = useState<Mode | null>(null)
  const [guestAccount, setGuestAccount] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const openRef = useRef(false)
  const textRef = useRef('')
  const saving = useRef(false)
  const ownerRef = useRef<CopyOwner | null>(null)
  const userIdRef = useRef<string | null>(null)
  const returnFocus = useRef<HTMLElement | null>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  openRef.current = open
  textRef.current = text

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!isBrainDumpShortcut(shortcutFromEvent(event, openRef.current))) return
      event.preventDefault()
      openCapture()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    const root = document.getElementById('app-content')
    if (!root) return
    if (open) root.setAttribute('inert', '')
    else root.removeAttribute('inert')
    return () => root.removeAttribute('inert')
  }, [open])

  useEffect(() => {
    if (!open) return
    inputRef.current?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      closeCapture()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  useEffect(() => {
    if (!open) return
    let active = true
    void readPresence(localStorage).then((presence) => {
      if (!active) return
      userIdRef.current = presence.userId
      ownerRef.current = ownerForSave(presence.mode, presence.userId)
      setMode(presence.mode)
      setGuestAccount(presence.mode === 'student' && presence.guest === true)
      const draft = readDraft(sessionStorage, ownerRef.current)
      textRef.current = draft
      setText(draft)
    })
    return () => {
      active = false
    }
  }, [open])

  const openCapture = () => {
    const active = document.activeElement
    returnFocus.current = active instanceof HTMLElement ? active : null
    textRef.current = ''
    setText('')
    setError('')
    setStatus('')
    setMode(null)
    setOpen(true)
  }

  const closeCapture = () => {
    if (ownerRef.current) writeDraft(sessionStorage, textRef.current, ownerRef.current)
    setOpen(false)
    notifyBrainDumpDraft()
    const back = returnFocus.current
    window.setTimeout(() => {
      if (back?.isConnected) back.focus()
    }, 0)
  }

  const submit = async () => {
    if (saving.current) return
    const typed = textRef.current
    const parsed = parseThoughtText(typed)
    if (!parsed.ok) {
      setError(parsed.message)
      setStatus('')
      return
    }
    saving.current = true
    setError('')
    try {
      const presence = mode ? { mode, userId: userIdRef.current } : await readPresence(localStorage)
      if (!mode) {
        userIdRef.current = presence.userId
        ownerRef.current = ownerForSave(presence.mode, presence.userId)
      }
      const currentMode = presence.mode
      setMode(currentMode)
      const viewer = viewerFor({ userId: userIdRef.current })
      const existing = currentMode === 'student' ? [] : guestItems(localStorage, viewer)
      const result = await persistCapture({
        mode: currentMode,
        userId: userIdRef.current,
        items: existing,
        text: typed,
        now: new Date().toISOString(),
        id: crypto.randomUUID(),
        storage: localStorage,
        create: createBrainItem,
      })
      if (!result.ok) {
        setError(result.message || t('brainDump.captureKept'))
        setStatus('')
        inputRef.current?.focus()
        return
      }
      const nextDraft = draftAfterSuccess(readDraft(sessionStorage, ownerRef.current), parsed.text)
      if (ownerRef.current) writeDraft(sessionStorage, nextDraft, ownerRef.current)
      textRef.current = nextDraft
      setText(nextDraft)
      setStatus(t('brainDump.caught'))
      notifyBrainDumpChanged()
      inputRef.current?.focus()
    } finally {
      saving.current = false
    }
  }

  const onDialogKey = (event: ReactKey<HTMLDivElement>) => {
    if (event.key !== 'Tab') return
    const root = dialogRef.current
    if (!root) return
    const items = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((element) => !element.hasAttribute('disabled'))
    const first = items[0]
    const last = items[items.length - 1]
    if (!first || !last) return
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }

  if (!open) return null

  return (
    <div className="brain-dump-overlay" onMouseDown={closeCapture}>
      <div
        ref={dialogRef}
        className="brain-dump-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={hintId}
        onMouseDown={(event) => event.stopPropagation()}
        onKeyDown={onDialogKey}
      >
        <h2 id={titleId}>{t('brainDump.catchTitle')}</h2>
        <p id={hintId}>{t('brainDump.catchLead')}</p>
        {mode ? <p>{storageLabel(mode, guestAccount)}</p> : <p>{t('brainDump.checkingSave')}</p>}
        <form
          onSubmit={(event: FormEvent<HTMLFormElement>) => {
            event.preventDefault()
            void submit()
          }}
        >
          <label className="sr-only" htmlFor="quick-capture-text">
            {t('brainDump.captureLabel')}
          </label>
          <textarea
            id="quick-capture-text"
            ref={inputRef}
            rows={3}
            value={text}
            placeholder={t('brainDump.capturePlaceholder')}
            aria-keyshortcuts="Shift+B"
            onChange={(event) => {
              textRef.current = event.target.value
              setText(event.target.value)
              if (ownerRef.current) writeDraft(sessionStorage, event.target.value, ownerRef.current)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault()
                void submit()
              }
            }}
          />
          {error ? (
            <p className="brain-dump-alert" role="alert">
              {mapUserFacingMessage(error)}
            </p>
          ) : null}
          {status ? (
            <p role="status">{status}</p>
          ) : null}
          <div className="brain-dump-dialog-actions">
            <button type="submit" className="button button-solid">
              {t('brainDump.saveThought')}
            </button>
            <button type="button" className="button" onClick={closeCapture}>
              {t('brainDump.close')}
            </button>
            <Link className="text-link" to="/brain-dump" onClick={closeCapture}>
              {t('brainDump.openInbox')}
            </Link>
          </div>
        </form>
      </div>
    </div>
  )
}
