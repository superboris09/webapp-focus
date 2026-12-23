import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { suggestedClock } from '../check-in/model'
import { resolveDuration } from './duration'
import { attachVisitServerId, canChooseSessionMode, commitVisitSession } from './focusHistory'
import {
  continueFocusSession,
  readFocusSession,
  SessionRequestError,
  startFocusSession,
  stopFocusSession,
  type SessionMode,
} from './focusSession'
import {
  abandonedRuns,
  clearLeftAt,
  clearTabRun,
  dropRuns,
  failureKeepsCountdown,
  holdRunLock,
  loadWasReload,
  planStoredRun,
  currentPageId,
  readTabRun,
  recordStopAttempt,
  releaseRunLock,
  reloadWasRequested,
  replacedPageId,
  runLocksAvailable,
  shouldForgetStoredRun,
  shouldKeepSessionOnHide,
  stampLeftAt,
  stopKeepalive,
  tabId,
  thisTabHoldsRunLock,
  watchLeave,
  writeTabRun,
  type PersistedRun,
} from './runResume'
import { remainingWholeSeconds, TimerRun, type Phase, type SaveState, type TimerRunSnapshot } from './timerRun'
import { EMPTY_STUDY_LINK, type StudyLinkValue } from '../study-link/options'

const EXTEND_SECONDS = 5 * 60
const USER_STOP_KEY = 'focus.userStop'
let providerMounts = 0
const MAX_RUN_SECONDS = 99 * 60 * 60 + 59 * 60 + 59

type RunMeta = {
  localKey: string
  mode: SessionMode
  startedAt: string
  durationSeconds: number
}

export type FocusTimerValue = {
  mode: SessionMode
  hours: string
  minutes: string
  seconds: string
  setHours: (value: string) => void
  setMinutes: (value: string) => void
  setSeconds: (value: string) => void
  duration: number
  remaining: number
  phase: Phase
  save: SaveState
  runId: string
  startedAt: string
  deadlineMs: number
  extendGeneration: number
  canExtend: boolean
  choosePreset: (minutes: number) => void
  chooseMode: (mode: SessionMode) => void
  start: () => void
  stop: () => void
  studyLink: StudyLinkValue
  setStudyLink: (value: StudyLinkValue) => void
  extend: (extraSeconds?: number) => boolean
  applyVisitMinutes: (value: string | null) => void
}

const FocusTimerContext = createContext<FocusTimerValue | null>(null)

export function useFocusTimer(): FocusTimerValue {
  const value = useContext(FocusTimerContext)
  if (!value) throw new Error('The focus timer is not available here')
  return value
}

/**
 * One countdown for the whole app. Leaving the timer page does not stop it,
 * so a heads-up can show on another page. Closing the tab still ends the
 * saved session, the same way leaving the timer page used to.
 */
export function FocusTimerProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<SessionMode>('work')
  const [hours, setHours] = useState('0')
  const [minutes, setMinutes] = useState('30')
  const [seconds, setSeconds] = useState('0')
  const [duration, setDuration] = useState(30 * 60)
  const [remaining, setRemaining] = useState(30 * 60)
  const [phase, setPhase] = useState<Phase>('idle')
  const [save, setSave] = useState<SaveState>('idle')
  const [runId, setRunId] = useState('')
  const [startedAt, setStartedAt] = useState('')
  const [deadlineMs, setDeadlineMs] = useState(0)
  const [extendGeneration, setExtendGeneration] = useState(0)
  const [runSerial, setRunSerial] = useState(0)
  const [studyLink, setStudyLink] = useState<StudyLinkValue>(EMPTY_STUDY_LINK)

  const phaseRef = useRef<Phase>('idle')
  const modeRef = useRef<SessionMode>('work')
  const durationRef = useRef(30 * 60)
  const runMetaRef = useRef<RunMeta | null>(null)
  const serverIdRef = useRef<string | null>(null)
  const committedRef = useRef(false)
  const engineRef = useRef<TimerRun | null>(null)
  const persistedRef = useRef<PersistedRun | null>(null)
  const lockFailedRef = useRef(false)
  const hearRef = useRef<(snapshot: TimerRunSnapshot) => void>(() => {})
  const studyLinkRef = useRef(studyLink)
  studyLinkRef.current = studyLink

  phaseRef.current = phase
  modeRef.current = mode
  durationRef.current = duration
  const draft = resolveDuration(hours, minutes, seconds)

  useEffect(() => {
    if (draft.total == null || phaseRef.current === 'running') return
    setDuration(draft.total)
    setRemaining(draft.total)
  }, [draft.total])

  function engine() {
    if (!engineRef.current) {
      engineRef.current = new TimerRun({
        async start(input, signal) {
          const meta = runMetaRef.current
          const record: PersistedRun = {
            tabId: tabId(sessionStorage),
            id: input.id,
            capability: input.capability,
            mode: input.mode,
            durationSeconds: input.durationSeconds,
            pageId: currentPageId(sessionStorage),
            localKey: meta?.localKey ?? input.id,
            startedAt: new Date().toISOString(),
            deadlineMs: Date.now() + input.durationSeconds * 1000,
            updatedAt: Date.now(),
          }
          persistedRef.current = record
          writeTabRun(sessionStorage, localStorage, record)
          try {
            await holdRunLock(record.id)
            lockFailedRef.current = false
          } catch {
            lockFailedRef.current = true
          }
          const session = await startFocusSession(
            input.durationSeconds,
            signal,
            input.mode,
            input,
            studyLinkRef.current,
          )
          serverIdRef.current = session.id
          if (meta) attachVisitServerId(meta.localKey, session.id)
          if (session.startedAt) {
            persistedRef.current = { ...record, startedAt: session.startedAt, updatedAt: Date.now() }
            writeTabRun(sessionStorage, localStorage, persistedRef.current)
          }
          return {
            id: session.id,
            capability: input.capability,
            startedAt: session.startedAt ?? new Date().toISOString(),
            durationSeconds: session.durationSeconds ?? input.durationSeconds,
          }
        },
        async stop(handle) {
          const duration = persistedRef.current?.durationSeconds ?? runMetaRef.current?.durationSeconds
          await stopFocusSession(handle.id, undefined, handle.capability, duration)
        },
        async read(handle, signal) {
          await readFocusSession(handle.id, signal, handle.capability)
        },
      })
    }
    return engineRef.current
  }

  function commitRun(remainingSeconds: number) {
    const meta = runMetaRef.current
    if (!meta || committedRef.current) return
    committedRef.current = true
    commitVisitSession({
      localKey: meta.localKey,
      serverId: serverIdRef.current,
      mode: meta.mode,
      durationSeconds: meta.durationSeconds,
      elapsedSeconds: Math.max(0, meta.durationSeconds - remainingSeconds),
      startedAt: meta.startedAt,
      stoppedAt: new Date().toISOString(),
    })
  }

  hearRef.current = (snapshot) => {
    phaseRef.current = snapshot.phase
    setPhase(snapshot.phase)
    setSave(snapshot.save)
    setRemaining(snapshot.remaining)
    setDeadlineMs(snapshot.deadlineMs)
    const stored = persistedRef.current
    if (stored && snapshot.phase === 'running' && snapshot.deadlineMs !== stored.deadlineMs) {
      const next = { ...stored, deadlineMs: snapshot.deadlineMs, updatedAt: Date.now() }
      persistedRef.current = next
      writeTabRun(sessionStorage, localStorage, next)
    }
    if (snapshot.phase === 'paused' || snapshot.phase === 'finished') {
      commitRun(snapshot.remaining)
      if (snapshot.save === 'stopped-saved' || snapshot.save === 'finished-saved') {
        const id = stored?.id
        persistedRef.current = null
        clearTabRun(sessionStorage, localStorage, tabId(sessionStorage))
        if (id) releaseRunLock(id)
      }
    }
  }

  async function confirmSavedRun(saved: PersistedRun, stillAlive: () => boolean) {
    if (loadWasReload()) {
      try {
        const continued = await continueFocusSession(
          saved.id,
          saved.capability,
          saved.durationSeconds,
          currentPageId(sessionStorage),
          replacedPageId(),
        )
        if (!stillAlive()) return
        if (continued.status === 'running') {
          const stored = persistedRef.current
          if (stored && typeof continued.resumeGeneration === 'number') {
            const next = {
              ...stored,
              resumeGeneration: continued.resumeGeneration,
              durationSeconds: continued.durationSeconds ?? stored.durationSeconds,
              pageId: currentPageId(sessionStorage) ?? stored.pageId,
            }
            persistedRef.current = next
            writeTabRun(sessionStorage, localStorage, next)
          }
          return
        }
      } catch (error) {
        if (!stillAlive()) return
        const status = error instanceof SessionRequestError ? error.status : null
        if (failureKeepsCountdown(status)) {
          setSave('running-local')
          return
        }
      }
    }
    try {
      const session = await readFocusSession(saved.id, undefined, saved.capability)
      if (!stillAlive()) return
      if (session.status === 'stopped') {
        persistedRef.current = null
        clearTabRun(sessionStorage, localStorage, saved.tabId)
        releaseRunLock(saved.id)
        engine().abandon((snapshot) => hearRef.current(snapshot))
        setRunId('')
      }
    } catch (error) {
      if (!stillAlive()) return
      const status = error instanceof SessionRequestError ? error.status : null
      if (failureKeepsCountdown(status)) {
        setSave('running-local')
        return
      }
      try {
        await stopFocusSession(
          saved.id,
          undefined,
          saved.capability,
          persistedRef.current?.durationSeconds ?? saved.durationSeconds,
        )
      } catch {
        /* a missing session is already closed */
      }
      if (!stillAlive()) return
      persistedRef.current = null
      clearTabRun(sessionStorage, localStorage, saved.tabId)
      releaseRunLock(saved.id)
      engine().abandon((snapshot) => hearRef.current(snapshot))
      setRunId('')
    }
  }

  useEffect(() => {
    const run = engine()
    run.arm()
    providerMounts += 1
    let alive = true
    const tab = tabId(sessionStorage)
    currentPageId(sessionStorage)
    void (async () => {
      const saved = readTabRun(sessionStorage)
      // A reload keeps the saved run. The new page sees navigation type "reload"
      // even when the reload button never told the previous page. A page that
      // hid without that confirmation left leftAt behind, and is stopped.
      const plan = sessionStorage.getItem(USER_STOP_KEY) === saved?.id ? 'stop' : planStoredRun(saved, Date.now(), loadWasReload())
      if (plan === 'resume' && saved) {
        const remaining = remainingWholeSeconds(saved.deadlineMs, Date.now())
        const adopted = run.adopt(
          { handle: { id: saved.id, capability: saved.capability }, deadlineMs: saved.deadlineMs, remaining },
          (snapshot) => hearRef.current(snapshot),
        )
        if (adopted) {
          const { leftAt: _left, ...resumed } = saved
          persistedRef.current = resumed
          clearLeftAt(sessionStorage, localStorage)
          runMetaRef.current = {
            localKey: saved.localKey,
            mode: saved.mode,
            startedAt: saved.startedAt,
            durationSeconds: saved.durationSeconds,
          }
          serverIdRef.current = saved.id
          committedRef.current = false
          const total = saved.durationSeconds
          setMode(saved.mode)
          setRunId(saved.localKey)
          setStartedAt(saved.startedAt)
          setDuration(total)
          setHours(String(Math.floor(total / 3600)))
          setMinutes(String(Math.floor((total % 3600) / 60)))
          setSeconds(String(total % 60))
        }
        // Development runs this effect twice. The second pass finds the timer
        // already running, so it still takes the lock. leftAt was cleared above.
        if (adopted || run.isRunning()) {
          try {
            await holdRunLock(saved.id)
            lockFailedRef.current = false
          } catch {
            lockFailedRef.current = true
          }
          if (!alive) return
          void confirmSavedRun(saved, () => alive)
        }
      } else if (plan === 'stop' && saved) {
        const stopping = { ...saved }
        if (sessionStorage.getItem(USER_STOP_KEY) === saved.id) delete stopping.leftAt
        stopKeepalive(stopping)
        clearTabRun(sessionStorage, localStorage, tab)
        persistedRef.current = null
        releaseRunLock(saved.id)
      }
      if (!alive) return
      const stale = await abandonedRuns(localStorage, tab, Date.now())
      if (!alive || stale.length === 0) return
      const dropped: string[] = []
      void Promise.all(
        stale.map(async (item) => {
          try {
            const stopped = await stopFocusSession(
              item.id,
              undefined,
              item.capability,
              item.durationSeconds,
              item.leftAt,
              item.resumeGeneration,
              item.pageId,
            )
            const outcome = stopped.status === 'stopped' ? 'stopped' : 'running'
            if (shouldForgetStoredRun(item, outcome, Date.now())) dropped.push(item.id)
            else if (outcome === 'running') recordStopAttempt(localStorage, item.id)
          } catch (error) {
            const status = error instanceof SessionRequestError ? error.status : null
            const outcome = status === 404 || status === 409 ? 'gone' : 'retry'
            if (shouldForgetStoredRun(item, outcome, Date.now())) dropped.push(item.id)
          }
        }),
      ).finally(() => {
        if (alive && dropped.length > 0) dropRuns(localStorage, dropped)
      })
    })()
    const unwatch = watchLeave(window)
    const onHide = (event: PageTransitionEvent) => {
      if (shouldKeepSessionOnHide({ persisted: event.persisted, reloadRequested: reloadWasRequested() })) return
      const current = readTabRun(sessionStorage)
      if (current && runLocksAvailable() && !thisTabHoldsRunLock(current.id)) {
        if (lockFailedRef.current) stampLeftAt(sessionStorage, localStorage, Date.now())
        return
      }
      if (current && sessionStorage.getItem(USER_STOP_KEY) === current.id) {
        const userStop = { ...current }
        delete userStop.leftAt
        stopKeepalive(userStop)
        return
      }
      const stamped = stampLeftAt(sessionStorage, localStorage, Date.now())
      if (stamped) stopKeepalive(stamped)
    }
    window.addEventListener('pagehide', onHide)
    return () => {
      alive = false
      providerMounts -= 1
      unwatch()
      window.removeEventListener('pagehide', onHide)
      queueMicrotask(() => {
        if (providerMounts > 0 || reloadWasRequested()) return
        if (run.isRunning()) commitRun(run.sampleRemaining())
        run.release()
      })
    }
  }, [])

  useEffect(() => {
    if (phase !== 'running') return
    let cancelled = false
    const tick = () => {
      if (cancelled) return
      const run = engineRef.current
      if (!run) return
      const next = run.sampleRemaining()
      setRemaining((prev) => (prev === next ? prev : next))
      if (run.shouldFinish()) {
        cancelled = true
        run.end('finished', (snapshot) => hearRef.current(snapshot))
      }
    }
    tick()
    const id = window.setInterval(tick, 250)
    return () => {
      cancelled = true
      window.clearInterval(id)
    }
  }, [phase, runSerial])

  const choosePreset = useCallback((nextMinutes: number) => {
    if (phaseRef.current === 'running') return
    const total = nextMinutes * 60
    setHours(String(Math.floor(nextMinutes / 60)))
    setMinutes(String(nextMinutes % 60))
    setSeconds('0')
    setDuration(total)
    setRemaining(total)
  }, [])

  const chooseMode = useCallback((next: SessionMode) => {
    if (!canChooseSessionMode(phaseRef.current)) return
    setMode(next)
  }, [])

  const applyVisitMinutes = useCallback((value: string | null) => {
    if (phaseRef.current === 'running' || phaseRef.current === 'paused') return
    const suggested = suggestedClock(value)
    if (!suggested) return
    if (phaseRef.current === 'finished') {
      setPhase('idle')
      setSave('idle')
      setRunId('')
      phaseRef.current = 'idle'
    }
    setHours(suggested.hours)
    setMinutes(suggested.minutes)
    setSeconds(suggested.seconds)
    setDuration(suggested.total)
    setRemaining(suggested.total)
  }, [])

  const startRun = useCallback(() => {
    const parsed = resolveDuration(hours, minutes, seconds)
    if (phaseRef.current === 'running' || parsed.total == null) return
    const from = remaining > 0 ? remaining : parsed.total
    committedRef.current = false
    serverIdRef.current = null
    const localKey = crypto.randomUUID()
    const runMode = modeRef.current
    const started = new Date().toISOString()
    runMetaRef.current = {
      localKey,
      mode: runMode,
      startedAt: started,
      durationSeconds: from,
    }
    sessionStorage.removeItem(USER_STOP_KEY)
    setRunId(localKey)
    setStartedAt(started)
    setExtendGeneration(0)
    setDuration(parsed.total)
    setRunSerial((value) => value + 1)
    engine().begin(from, (snapshot) => hearRef.current(snapshot), runMode)
  }, [hours, minutes, seconds, remaining])

  const stop = useCallback(() => {
    const id = persistedRef.current?.id
    if (id) sessionStorage.setItem(USER_STOP_KEY, id)
    engine().end('stopped', (snapshot) => hearRef.current(snapshot))
  }, [])

  const extend = useCallback((extraSeconds = EXTEND_SECONDS) => {
    if (phaseRef.current !== 'running' || modeRef.current !== 'work') return false
    const ok = engine().extend(extraSeconds, (snapshot) => hearRef.current(snapshot))
    if (!ok) return false
    const next = durationRef.current + extraSeconds
    const meta = runMetaRef.current
    if (meta) meta.durationSeconds = next
    if (persistedRef.current) {
      const updated = { ...persistedRef.current, durationSeconds: next, updatedAt: Date.now() }
      persistedRef.current = updated
      writeTabRun(sessionStorage, localStorage, updated)
    }
    setExtendGeneration((value) => value + 1)
    setDuration(next)
    setHours(String(Math.floor(next / 3600)))
    setMinutes(String(Math.floor((next % 3600) / 60)))
    setSeconds(String(next % 60))
    return true
  }, [])

  const canExtend =
    phase === 'running' &&
    mode === 'work' &&
    (save === 'running-saved' || save === 'running-local') &&
    remaining > 0 &&
    remaining + EXTEND_SECONDS <= MAX_RUN_SECONDS

  const value: FocusTimerValue = {
    mode,
    hours,
    minutes,
    seconds,
    setHours,
    setMinutes,
    setSeconds,
    duration,
    remaining,
    phase,
    save,
    runId,
    startedAt,
    deadlineMs,
    extendGeneration,
    canExtend,
    choosePreset,
    chooseMode,
    start: startRun,
    stop,
    extend,
    applyVisitMinutes,
    studyLink,
    setStudyLink,
  }

  return <FocusTimerContext.Provider value={value}>{children}</FocusTimerContext.Provider>
}
