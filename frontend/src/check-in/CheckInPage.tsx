import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { guestItems } from '../brain-dump/actions'
import { listBrainItems } from '../brain-dump/client'
import { readPresence, signedOutForCertain, viewerFor } from '../device'
import { loadFocusHistory } from '../focus/focusHistory'
import { mapUserFacingMessage, useI18n } from '../i18n'
import { returnQuery } from '../identity/returnPath'
import SiteFooter from '../shell/SiteFooter'
import SiteHeader from '../shell/SiteHeader'
import { flushAccountCheckIns, importGuestCheckIns, mergeHeldCheckIns, pendingGuestCount, persistCheckIn, visibleCheckIns, type SaveResult } from './actions'
import { listCheckIns, saveCheckIn, savePhoneCheckIn } from './client'
import InsightsPanel from './InsightsPanel'
import StudyLinkPicker from '../study-link/StudyLinkPicker'
import type { StudyLinkValue } from '../study-link/options'
import {
  ENERGIES,
  MOODS,
  completeCheckIn,
  energyLabel,
  moodLabel,
  openTasks,
  readPromptEnabled,
  storageLabel,
  suggest,
  taskFitCopy,
  timerHref,
  writePromptEnabled,
  type CheckIn,
  type Energy,
  type FocusPoint,
  type Mode,
  type Mood,
  type OpenTask,
} from './model'
import './checkIn.css'

export default function CheckInPage({ view = 'check-in' }: { view?: 'check-in' | 'insights' }) {
  const { t } = useI18n()
  const navigate = useNavigate()
  const [phase, setPhase] = useState<'loading' | 'ready'>('loading')
  const [mode, setMode] = useState<Mode>('guest')
  const [guestAccount, setGuestAccount] = useState(false)
  const [items, setItems] = useState<CheckIn[]>([])
  const [guestCount, setGuestCount] = useState(0)
  const [tasks, setTasks] = useState<OpenTask[]>([])
  const [tasksNote, setTasksNote] = useState('')
  const [energy, setEnergy] = useState<Energy | null>(null)
  const [mood, setMood] = useState<Mood | null>(null)
  const [note, setNote] = useState('')
  const [studyLink, setStudyLink] = useState<StudyLinkValue>({ moduleId: null, taskId: null })
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [held, setHeld] = useState<CheckIn | null>(null)
  const [promptOn, setPromptOn] = useState(true)
  const [promptProblem, setPromptProblem] = useState('')
  const [sessions, setSessions] = useState<FocusPoint[]>([])
  const [sessionSource, setSessionSource] = useState<'server' | 'visit' | 'unavailable'>('unavailable')
  const [loadProblem, setLoadProblem] = useState('')
  const [saving, setSaving] = useState(false)
  const [timeZone] = useState(() => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC')

  const idRef = useRef(crypto.randomUUID())
  const createdAtRef = useRef<string | null>(null)
  const energyRef = useRef<Energy | null>(null)
  const moodRef = useRef<Mood | null>(null)
  const noteRef = useRef('')
  const linkRef = useRef<StudyLinkValue>({ moduleId: null, taskId: null })
  const modeRef = useRef<Mode>('guest')
  const itemsRef = useRef<CheckIn[]>([])
  const noteTimer = useRef<number | null>(null)
  const saveQueue = useRef<Promise<void>>(Promise.resolve())
  const saveToken = useRef(0)
  const importing = useRef(false)
  const userIdRef = useRef<string | null>(null)
  const firstEnergy = useRef<HTMLInputElement>(null)
  const focusedOnce = useRef(false)

  energyRef.current = energy
  moodRef.current = mood
  noteRef.current = note
  linkRef.current = studyLink
  modeRef.current = mode
  itemsRef.current = items

  useEffect(() => {
    let active = true
    void (async () => {
      const presence = await readPresence(localStorage)
      if (!active) return
      userIdRef.current = presence.userId
      setGuestAccount(presence.mode === 'student' && presence.guest === true)
      const viewer = viewerFor(presence)
      const local = visibleCheckIns(localStorage, viewer)
      let resolved: Mode = presence.mode
      let nextItems = local
      let problem = ''
      let guests = 0
      if (presence.mode === 'student' && presence.userId) {
        await flushAccountCheckIns({
          storage: localStorage,
          userId: presence.userId,
          now: Date.now(),
          sentAt: () => new Date().toISOString(),
          newId: () => crypto.randomUUID(),
          post: savePhoneCheckIn,
        })
        if (!active) return
        const listed = await listCheckIns()
        if (!active) return
        if (listed.ok) {
          resolved = 'student'
          nextItems = mergeHeldCheckIns(listed.items, visibleCheckIns(localStorage, presence.userId))
          guests = pendingGuestCount(localStorage, Date.now())
        } else if (listed.status === 401 && (await signedOutForCertain(localStorage))) {
          resolved = 'guest'
          userIdRef.current = null
          nextItems = visibleCheckIns(localStorage, 'guest')
        } else {
          resolved = 'offline'
          nextItems = local
          problem =
            listed.status === 401
              ? t('checkIn.accountUnreachable')
              : listed.message
        }
      }
      if (!active) return
      setMode(resolved)
      setItems(nextItems)
      setGuestCount(guests)
      setLoadProblem(problem)
      setPromptOn(readPromptEnabled(localStorage))

      if (resolved === 'student') {
        const listedTasks = await listBrainItems()
        if (!active) return
        if (listedTasks.ok) {
          setTasks(openTasks(listedTasks.items))
          setTasksNote('')
        } else {
          setTasks(openTasks(guestItems(localStorage, userIdRef.current)))
          setTasksNote(t('checkIn.tasksUnavailable'))
        }
      } else {
        setTasks(openTasks(guestItems(localStorage, resolved === 'guest' ? 'guest' : userIdRef.current)))
        setTasksNote('')
      }

      try {
        const history = await loadFocusHistory('month')
        if (!active) return
        setSessions(
          history.sessions.map((session) => ({
            id: session.id,
            mode: session.mode,
            startedAt: session.startedAt,
            elapsedSeconds: session.elapsedSeconds,
          })),
        )
        if (history.source === 'server') setSessionSource('server')
        else if (history.reason === 'unavailable') setSessionSource('unavailable')
        else setSessionSource('visit')
      } catch {
        if (active) setSessionSource('unavailable')
      }
      if (active) setPhase('ready')
    })()
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (phase !== 'ready' || view !== 'check-in' || focusedOnce.current) return
    focusedOnce.current = true
    firstEnergy.current?.focus()
  }, [phase, view])

  useEffect(
    () => () => {
      if (noteTimer.current !== null) window.clearTimeout(noteTimer.current)
    },
    [],
  )

  const applySave = (result: SaveResult) => {
    if (result.ok) {
      setItems(result.items)
      setHeld(null)
      setError('')
      setStatus(result.message)
      if (result.where === 'device' && modeRef.current === 'student') {
        setGuestCount(pendingGuestCount(localStorage, Date.now()))
      }
      return
    }
    setHeld(result.held)
    setError(result.message)
    setStatus('')
  }

  const enqueueSave = (): Promise<boolean> => {
    const token = ++saveToken.current
    const snapshot = {
      energy: energyRef.current,
      mood: moodRef.current,
      note: noteRef.current,
      moduleId: linkRef.current.moduleId,
      taskId: linkRef.current.taskId,
    }
    if (!snapshot.energy) return Promise.resolve(false)
    if (!createdAtRef.current) createdAtRef.current = new Date().toISOString()
    const createdAt = createdAtRef.current
    const built = completeCheckIn(snapshot, createdAt, idRef.current)
    if (!built.ok) {
      setError(built.message)
      setStatus('')
      return Promise.resolve(false)
    }
    setSaving(true)
    const run = saveQueue.current.then(async () => {
      try {
        const result = await persistCheckIn({
          mode: modeRef.current,
          items: itemsRef.current,
          checkIn: built.checkIn,
          storage: localStorage,
          userId: userIdRef.current,
          save: saveCheckIn,
        })
        if (token !== saveToken.current) return false
        applySave(result)
        return result.ok
      } catch {
        if (token !== saveToken.current) return false
        setHeld(built.checkIn)
        setError(t('checkIn.saveFailed'))
        setStatus('')
        return false
      }
    })
    saveQueue.current = run.then(
      () => undefined,
      () => undefined,
    )
    return run.finally(() => {
      if (token === saveToken.current) setSaving(false)
    })
  }

  const scheduleNoteSave = () => {
    if (noteTimer.current !== null) window.clearTimeout(noteTimer.current)
    noteTimer.current = window.setTimeout(() => {
      noteTimer.current = null
      if (energyRef.current) void enqueueSave()
    }, 400)
  }

  const onEnergy = (next: Energy) => {
    energyRef.current = next
    if (!createdAtRef.current) createdAtRef.current = new Date().toISOString()
    setEnergy(next)
    setError('')
    void enqueueSave()
  }

  const onMood = (next: Mood) => {
    const value = moodRef.current === next ? null : next
    moodRef.current = value
    setMood(value)
    if (energyRef.current) void enqueueSave()
  }

  const onNote = (value: string) => {
    noteRef.current = value
    setNote(value)
    if (energyRef.current) scheduleNoteSave()
  }

  const onPrompt = () => {
    const next = !promptOn
    const written = writePromptEnabled(localStorage, next)
    if (!written.ok) {
      setPromptProblem(t('checkIn.promptRememberFailed'))
      return
    }
    setPromptProblem('')
    setPromptOn(next)
  }

  const onImport = async () => {
    if (importing.current) return
    importing.current = true
    setError('')
    try {
      const userId = userIdRef.current
      if (!userId) return
      const result = await importGuestCheckIns({
        storage: localStorage,
        userId,
        now: Date.now(),
        sentAt: () => new Date().toISOString(),
        newId: () => crypto.randomUUID(),
        post: savePhoneCheckIn,
      })
      const listed = await listCheckIns()
      if (listed.ok) setItems(listed.items)
      setGuestCount(pendingGuestCount(localStorage, Date.now()))
      if (!result.ok) {
        setError(t('checkIn.importPartialStorage'))
      } else if (result.remaining.length > 0) {
        setError(t('checkIn.importPartial'))
      } else {
        setStatus(t('checkIn.importDone'))
      }
    } finally {
      importing.current = false
    }
  }

  const flushNote = () => {
    if (noteTimer.current !== null) {
      window.clearTimeout(noteTimer.current)
      noteTimer.current = null
    }
  }

  const onSkip = async () => {
    flushNote()
    if (energyRef.current) {
      const saved = await enqueueSave()
      if (!saved) return
    }
    navigate('/dashboard')
  }

  const onStart = async () => {
    flushNote()
    const saved = await enqueueSave()
    if (!saved) return
    const minutes = energyRef.current ? suggest(energyRef.current, tasks).minutes : null
    if (minutes === null) return
    navigate(timerHref(minutes))
  }

  const suggestion = energy ? suggest(energy, tasks) : null
  const signIn = `/login${returnQuery(view === 'insights' ? '/check-in/insights' : '/check-in')}`
  const title = view === 'insights' ? t('checkIn.insightsTitle') : t('checkIn.title')
  const kicker = view === 'insights' ? t('checkIn.title') : t('checkIn.kicker')

  return (
    <>
      <SiteHeader />
      <main className="check-in">
        <p className="kicker">{kicker}</p>
        <h1>{title}</h1>
        <p className="check-in-lead">
          {view === 'insights' ? t('checkIn.insightsLead') : t('checkIn.lead')}
        </p>
        {phase === 'loading' ? <p className="check-in-note">{t('checkIn.opening')}</p> : null}
        {phase === 'ready' && mode === 'student' ? <p className="check-in-note">{storageLabel(mode, guestAccount)}</p> : null}
        {phase === 'ready' && mode !== 'student' ? (
          <p className="check-in-note">
            {storageLabel(mode)} <Link to={signIn}>{t('checkIn.signIn')}</Link>{t('checkIn.signInKeep')}
          </p>
        ) : null}
        {mode === 'student' && guestCount > 0 ? (
          <div className="check-in-banner">
            <p>{t('checkIn.guestCheckIns')}</p>
            <button type="button" className="button button-solid" onClick={() => void onImport()}>
              {t('checkIn.bringIn')}
            </button>
          </div>
        ) : null}
        {loadProblem ? (
          <p className="check-in-alert" role="alert">
            {mapUserFacingMessage(loadProblem)}
          </p>
        ) : null}

        {view === 'insights' ? (
          <>
            {phase === 'ready' ? (
              <InsightsPanel items={items} sessions={sessions} sessionSource={sessionSource} timeZone={timeZone} />
            ) : null}
            <p className="check-in-actions">
              <Link className="button button-solid" to="/check-in">
                {t('checkIn.newCheckIn')}
              </Link>
            </p>
          </>
        ) : (
          <>
            <div className="check-in-actions">
              <button type="button" className="button" onClick={onSkip}>
                {t('checkIn.skip')}
              </button>
            </div>
            <form
              className="check-in-form"
              onSubmit={(event) => {
                event.preventDefault()
                if (suggestion) void onStart()
              }}
            >
              <fieldset className="check-in-choices" aria-describedby="check-in-energy-hint">
                <legend>{t('checkIn.energyLegend')}</legend>
                {ENERGIES.map((option, index) => (
                  <label key={option.id} className="check-in-choice">
                    <input
                      ref={index === 0 ? firstEnergy : undefined}
                      type="radio"
                      name="energy"
                      value={option.id}
                      checked={energy === option.id}
                      onChange={() => onEnergy(option.id)}
                    />
                    <span>{energyLabel(option.id)}</span>
                  </label>
                ))}
              </fieldset>
              <p className="check-in-hint" id="check-in-energy-hint">
                {t('checkIn.energyHint')}
              </p>

              <fieldset className="check-in-choices is-mood">
                <legend>{t('checkIn.moodLegend')}</legend>
                {MOODS.map((option) => (
                  <label key={option.id} className="check-in-choice">
                    <input
                      type="radio"
                      name="mood"
                      value={option.id}
                      checked={mood === option.id}
                      onChange={() => onMood(option.id)}
                    />
                    <span>{moodLabel(option.id)}</span>
                  </label>
                ))}
              </fieldset>
              {mood ? (
                <button type="button" className="button" onClick={() => onMood(mood)}>
                  {t('checkIn.clearMood')}
                </button>
              ) : null}

              <label htmlFor="check-in-note">{t('checkIn.noteLabel')}</label>
              <input
                id="check-in-note"
                className="check-in-note-field"
                type="text"
                maxLength={280}
                value={note}
                placeholder={t('checkIn.notePlaceholder')}
                aria-describedby="check-in-note-hint"
                onChange={(event) => onNote(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') event.preventDefault()
                }}
              />
              <p id="check-in-note-hint" className="check-in-hint">
                {t('checkIn.noteHint')}
              </p>
              <StudyLinkPicker
                id="check-in-study-link"
                legend={t('checkIn.linkCheckIn')}
                value={studyLink}
                onChange={(next) => {
                  linkRef.current = next
                  setStudyLink(next)
                  if (energyRef.current) void enqueueSave()
                }}
              />

              {suggestion ? (
                <section className="check-in-suggestion" aria-labelledby="check-in-suggestion-heading">
                  <p className="check-in-kicker">{suggestion.sizeLabel}</p>
                  <h2 id="check-in-suggestion-heading">{t('checkIn.minutes', { count: suggestion.minutes })}</h2>
                  <p role="status">{suggestion.summary}</p>
                  <p className="check-in-fit">{taskFitCopy(suggestion)}</p>
                  {tasksNote ? <p className="check-in-hint">{tasksNote}</p> : null}
                  {suggestion.tasks.length > 0 ? (
                    <ul className="check-in-tasks">
                      {suggestion.tasks.map((task) => (
                        <li key={task.id}>
                          <p>{task.text}</p>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  <div className="check-in-actions">
                    <button type="button" className="button button-solid" disabled={saving} onClick={() => void onStart()}>
                      {saving ? t('checkIn.saving') : t('checkIn.startMinutes', { count: suggestion.minutes })}
                    </button>
                    <Link className="button" to="/brain-dump">
                      {t('checkIn.brainDumpTasks')}
                    </Link>
                  </div>
                </section>
              ) : null}
            </form>

            {error ? (
              <div className="check-in-held" role="alert">
                <p>{mapUserFacingMessage(error)}</p>
                {held ? (
                  <p>
                    {t('checkIn.stillOnPage', { energy: energyLabel(held.energy) })}
                    {held.note ? `: ${held.note}` : ''}.
                  </p>
                ) : null}
                {held ? (
                  <button type="button" className="button" onClick={() => void enqueueSave()}>
                    {t('checkIn.tryAgain')}
                  </button>
                ) : null}
              </div>
            ) : null}
            {status ? (
              <p className="check-in-note" role="status">
                {mapUserFacingMessage(status)}
              </p>
            ) : null}

            <div className="check-in-setting">
              <button
                type="button"
                className="theme-switch"
                role="switch"
                aria-checked={promptOn}
                onClick={onPrompt}
              >
                <span className="theme-switch-track" aria-hidden="true">
                  <span className="theme-switch-thumb" />
                </span>
                {t('checkIn.reminderOnTimer')}
              </button>
              {promptProblem ? (
                <p className="check-in-alert" role="alert">
                  {promptProblem}
                </p>
              ) : (
                <p className="check-in-hint">{t('checkIn.reminderHint')}</p>
              )}
            </div>
            <p className="check-in-actions">
              <Link className="button" to="/check-in/insights">
                {t('checkIn.seePattern')}
              </Link>
            </p>
          </>
        )}
      </main>
      <SiteFooter />
    </>
  )
}
