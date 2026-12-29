import { useCallback, useEffect, useRef, useState } from 'react'
import { suggestedClock } from '../check-in/model'
import { EMPTY_STUDY_LINK, type StudyLinkValue } from '../study-link/options'
import { resolveDuration } from './duration'
import { canChooseSessionMode, commitVisitSession } from './focusHistory'
import { type SessionMode } from './focusSession'
import type { FocusTimerValue } from './focusTimerContext'
import { createFocusEngine, type RunMeta } from './focusTimerEngine'
import { clearTabRun, releaseRunLock, tabId, writeTabRun, type PersistedRun } from './runResume'
import { TimerRun, type Phase, type SaveState, type TimerRunSnapshot } from './timerRun'
import { USER_STOP_KEY, useFocusTimerResume } from './useFocusTimerResume'

const EXTEND_SECONDS = 5 * 60
const MAX_RUN_SECONDS = 99 * 60 * 60 + 59 * 60 + 59

/** Live countdown state, start/stop/extend, and the saved-run resume wiring. */
export function useFocusTimerController(): FocusTimerValue {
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
      engineRef.current = createFocusEngine({
        runMetaRef,
        persistedRef,
        lockFailedRef,
        serverIdRef,
        studyLinkRef,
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

  useFocusTimerResume({
    engine,
    hearRef,
    persistedRef,
    lockFailedRef,
    runMetaRef,
    serverIdRef,
    committedRef,
    commitRun,
    setSave,
    setMode,
    setRunId,
    setStartedAt,
    setDuration,
    setHours,
    setMinutes,
    setSeconds,
  })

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

  return {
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
}
