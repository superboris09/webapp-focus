import { useEffect, type Dispatch, type MutableRefObject, type SetStateAction } from 'react'
import {
  continueFocusSession,
  readFocusSession,
  SessionRequestError,
  stopFocusSession,
  type SessionMode,
} from './focusSession'
import type { RunMeta } from './focusTimerEngine'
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
import { remainingWholeSeconds, type SaveState, type TimerRun, type TimerRunSnapshot } from './timerRun'

export const USER_STOP_KEY = 'focus.userStop'
let providerMounts = 0

type ResumeInput = {
  engine: () => TimerRun
  hearRef: MutableRefObject<(snapshot: TimerRunSnapshot) => void>
  persistedRef: MutableRefObject<PersistedRun | null>
  lockFailedRef: MutableRefObject<boolean>
  runMetaRef: MutableRefObject<RunMeta | null>
  serverIdRef: MutableRefObject<string | null>
  committedRef: MutableRefObject<boolean>
  commitRun: (remainingSeconds: number) => void
  setSave: Dispatch<SetStateAction<SaveState>>
  setMode: Dispatch<SetStateAction<SessionMode>>
  setRunId: Dispatch<SetStateAction<string>>
  setStartedAt: Dispatch<SetStateAction<string>>
  setDuration: Dispatch<SetStateAction<number>>
  setHours: Dispatch<SetStateAction<string>>
  setMinutes: Dispatch<SetStateAction<string>>
  setSeconds: Dispatch<SetStateAction<string>>
}

/** Restores a saved run after reload, and stops it when this tab actually left. */
export function useFocusTimerResume(input: ResumeInput) {
  const {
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
  } = input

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
    // The resume wiring is mount-only, matching the original provider.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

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
}
