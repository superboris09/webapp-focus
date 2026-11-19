import { useEffect, useRef, useState } from 'react'
import TimerPrompt from '../check-in/TimerPrompt'
import { suggestedClock } from '../check-in/model'
import SiteFooter from '../shell/SiteFooter'
import SiteHeader from '../shell/SiteHeader'
import AnalogClock from './AnalogClock'
import {
  PRESETS,
  describeRemaining,
  firstDurationError,
  formatClock,
  resolveDuration,
} from './duration'
import {
  canChooseSessionMode,
  commitVisitSession,
  attachVisitServerId,
  loadFocusHistory,
  localHistory,
  subscribeVisitHistory,
  type FocusHistoryView,
  type HistoryRange,
} from './focusHistory'
import { readFocusSession, startFocusSession, stopFocusSession, type SessionMode } from './focusSession'
import { TimerRun, type TimerRunSnapshot } from './timerRun'
import SessionTimelapse from './SessionTimelapse'
import './timer.css'
import '../check-in/checkIn.css'

type Phase = 'idle' | 'running' | 'paused' | 'finished'

type SaveState =
  | 'idle'
  | 'saving'
  | 'running-saved'
  | 'running-local'
  | 'stopped-saved'
  | 'stopped-local'
  | 'finished-saved'
  | 'finished-local'

type RunMeta = {
  localKey: string
  mode: SessionMode
  startedAt: string
  durationSeconds: number
}

const SAVE_COPY: Record<SaveState, string> = {
  idle: 'Ready. Starting saves a session when the server answers.',
  saving: 'Counting down. Asking the server to save this session.',
  'running-saved': 'Counting down. This session is saved.',
  'running-local': 'Counting down on this page. This session was not saved.',
  'stopped-saved': 'Stopped. This session was saved.',
  'stopped-local': 'Stopped on this page. This session was not saved.',
  'finished-saved': 'Time is up. This session was saved.',
  'finished-local': 'Time is up. This session was not saved.',
}

function unsaved(save: SaveState) {
  return save === 'running-local' || save === 'stopped-local' || save === 'finished-local'
}

function initialClock() {
  const suggested = suggestedClock(new URLSearchParams(window.location.search).get('minutes'))
  if (!suggested) return { hours: '0', minutes: '30', seconds: '0', total: 30 * 60, suggestedMinutes: null as number | null }
  return { ...suggested, suggestedMinutes: suggested.total / 60 }
}

export default function TimerPage() {
  const [clock] = useState(initialClock)
  const [analog, setAnalog] = useState(
    () => !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )
  const [mode, setMode] = useState<SessionMode>('work')
  const [hours, setHours] = useState(clock.hours)
  const [minutes, setMinutes] = useState(clock.minutes)
  const [seconds, setSeconds] = useState(clock.seconds)
  const [duration, setDuration] = useState(clock.total)
  const [remaining, setRemaining] = useState(clock.total)
  const [phase, setPhase] = useState<Phase>('idle')
  const [save, setSave] = useState<SaveState>('idle')
  const [runId, setRunId] = useState(0)
  const [range, setRange] = useState<HistoryRange>('week')
  const [historyVersion, setHistoryVersion] = useState(0)
  const [history, setHistory] = useState<FocusHistoryView>(() => localHistory('week'))

  const phaseRef = useRef<Phase>('idle')
  const modeRef = useRef<SessionMode>('work')
  const runMetaRef = useRef<RunMeta | null>(null)
  const serverIdRef = useRef<string | null>(null)
  const committedRef = useRef(false)
  const engineRef = useRef<TimerRun | null>(null)
  const hearRef = useRef<(snapshot: TimerRunSnapshot) => void>(() => {})

  phaseRef.current = phase
  modeRef.current = mode
  const draft = resolveDuration(hours, minutes, seconds)
  const message = firstDurationError(draft)
  const running = phase === 'running'
  const canChoose = canChooseSessionMode(phase)
  const modeName = mode === 'work' ? 'Work' : 'Pause'

  useEffect(() => {
    if (draft.total == null) return
    setDuration(draft.total)
    if (phaseRef.current !== 'running') setRemaining(draft.total)
  }, [draft.total])

  useEffect(() => subscribeVisitHistory(() => setHistoryVersion((value) => value + 1)), [])

  useEffect(() => {
    let active = true
    const controller = new AbortController()
    setHistory((current) => {
      const local = localHistory(range)
      const sameRange = current.range === range
      return {
        range,
        source: sameRange ? current.source : 'visit',
        pending: true,
        sessions: local.sessions.length > 0 ? local.sessions : sameRange ? current.sessions : [],
      }
    })
    void loadFocusHistory(range, controller.signal)
      .then((view) => {
        if (active) setHistory(view)
      })
      .catch(() => {
        /* An aborted load is replaced by the next one. */
      })
    return () => {
      active = false
      controller.abort()
    }
  }, [range, historyVersion])

  function engine() {
    if (!engineRef.current) {
      engineRef.current = new TimerRun({
        async start(input, signal) {
          const session = await startFocusSession(input.durationSeconds, signal, input.mode, input)
          serverIdRef.current = session.id
          const meta = runMetaRef.current
          if (meta) attachVisitServerId(meta.localKey, session.id)
          return {
            id: session.id,
            capability: input.capability,
            startedAt: session.startedAt ?? new Date().toISOString(),
            durationSeconds: session.durationSeconds ?? input.durationSeconds,
          }
        },
        async stop(handle) {
          await stopFocusSession(handle.id, undefined, handle.capability)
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
    if (snapshot.phase === 'paused' || snapshot.phase === 'finished') commitRun(snapshot.remaining)
  }

  useEffect(() => {
    const run = engine()
    run.arm()
    return () => {
      if (run.isRunning()) commitRun(run.sampleRemaining())
      run.release()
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
  }, [phase, runId])

  const choosePreset = (nextMinutes: number) => {
    if (phaseRef.current === 'running') return
    const total = nextMinutes * 60
    setHours(String(Math.floor(nextMinutes / 60)))
    setMinutes(String(nextMinutes % 60))
    setSeconds('0')
    setDuration(total)
    setRemaining(total)
  }

  const chooseMode = (next: SessionMode) => {
    if (!canChooseSessionMode(phaseRef.current)) return
    setMode(next)
  }

  const onStart = () => {
    if (phaseRef.current === 'running' || draft.total == null) return
    const from = remaining > 0 ? remaining : draft.total
    committedRef.current = false
    serverIdRef.current = null
    const localKey = crypto.randomUUID()
    const runMode = modeRef.current
    runMetaRef.current = {
      localKey,
      mode: runMode,
      startedAt: new Date().toISOString(),
      durationSeconds: from,
    }
    setDuration(draft.total)
    setRunId((value) => value + 1)
    engine().begin(from, (snapshot) => hearRef.current(snapshot), runMode)
  }

  const ratio = duration > 0 ? Math.min(1, Math.max(0, remaining / duration)) : 0
  const spoken = `${modeName}. ${describeRemaining(remaining)}`
  const showAnalog = analog

  return (
    <>
      <SiteHeader />
      <main className="timer-page" data-mode={mode}>
        <div className="timer-toolbar">
            <div
              className="timer-mode"
              role="group"
              aria-label="Work or break"
              aria-describedby={canChoose ? undefined : 'timer-mode-lock'}
            >
              <button
                type="button"
                aria-pressed={mode === 'work'}
                disabled={!canChoose}
                onClick={() => chooseMode('work')}
              >
                Work
              </button>
              <button
                type="button"
                aria-pressed={mode === 'pause'}
                aria-label="Pause, a break"
                disabled={!canChoose}
                onClick={() => chooseMode('pause')}
              >
                Pause
              </button>
            </div>
            <button
              type="button"
              className="theme-switch timer-switch"
              role="switch"
              aria-checked={showAnalog}
              aria-label="Analog clock"
              onClick={() => setAnalog((value) => !value)}
            >
              <span className="theme-switch-track" aria-hidden="true">
                <span className="theme-switch-thumb" />
              </span>
              {showAnalog ? 'Analog' : 'Digital'}
            </button>
          </div>
          {canChoose ? null : (
            <p id="timer-mode-lock" className="sr-only">
              Mode stays with this run until the timer is finished.
            </p>
          )}

          <div className="timer-stage">
          <div className="timer-readout">
            <p className="timer-mode-name">{modeName}</p>
            {showAnalog ? (
              <>
                <AnalogClock remaining={remaining} duration={duration} mode={mode} />
                <p className="sr-only" role="timer">
                  {spoken}
                </p>
              </>
            ) : (
              <p className="digital-clock" role="timer" aria-label={spoken}>
                {formatClock(remaining)}
              </p>
            )}
            {showAnalog ? null : (
              <div className="digital-progress" aria-hidden="true">
                <span style={{ width: `${ratio * 100}%` }} />
              </div>
            )}
          </div>

          <div className="timer-dock">
            <p className="timer-of">Set for {formatClock(duration)}</p>
            {running ? <p className="timer-hint">Stop to change the length.</p> : null}
            <fieldset className="timer-fieldset" disabled={running}>
              <legend className="sr-only">Session length</legend>
              <div className="timer-presets" role="group" aria-label="Duration presets">
                {PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className="timer-chip"
                    aria-pressed={draft.seconds === 0 && draft.total === preset * 60}
                    onClick={() => choosePreset(preset)}
                  >
                    {preset} min
                  </button>
                ))}
              </div>
              <div className="timer-entry">
                <label>
                  <span>hrs</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={99}
                    step={1}
                    value={hours}
                    aria-invalid={draft.errors.hours ? true : undefined}
                    aria-describedby={draft.errors.hours ? 'timer-length-error' : undefined}
                    onChange={(event) => setHours(event.target.value)}
                    onWheel={(event) => event.currentTarget.blur()}
                  />
                </label>
                <label>
                  <span>min</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={59}
                    step={1}
                    value={minutes}
                    aria-invalid={draft.errors.minutes ? true : undefined}
                    aria-describedby={draft.errors.minutes ? 'timer-length-error' : undefined}
                    onChange={(event) => setMinutes(event.target.value)}
                    onWheel={(event) => event.currentTarget.blur()}
                  />
                </label>
                <label>
                  <span>seconds</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={59}
                    step={1}
                    value={seconds}
                    aria-invalid={draft.errors.seconds ? true : undefined}
                    aria-describedby={draft.errors.seconds || draft.errors.form ? 'timer-length-error' : undefined}
                    onChange={(event) => setSeconds(event.target.value)}
                    onWheel={(event) => event.currentTarget.blur()}
                  />
                </label>
              </div>
              {message ? (
                <p className="timer-error" id="timer-length-error" role="alert">
                  {message}
                </p>
              ) : null}
            </fieldset>
            <TimerPrompt timerBusy={phase !== 'idle'} suggestedMinutes={clock.suggestedMinutes} />
            <div className="timer-actions">
              <button
                type="button"
                className={running ? 'button' : 'button button-solid'}
                disabled={running || draft.total == null}
                onClick={onStart}
              >
                Start
              </button>
              <button
                type="button"
                className={running ? 'button button-solid' : 'button'}
                disabled={!running}
                onClick={() => engine().end('stopped', (snapshot) => hearRef.current(snapshot))}
              >
                Stop
              </button>
            </div>
            <p className="timer-status" role="status" data-tone={unsaved(save) ? 'warn' : undefined}>
              {SAVE_COPY[save]}
            </p>
          </div>
        </div>
        <SessionTimelapse view={history} range={range} onRange={setRange} />
      </main>
      <SiteFooter />
    </>
  )
}
