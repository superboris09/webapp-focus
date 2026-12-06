import { createSessionCredentials, type SessionMode } from './focusSession'

export type Phase = 'idle' | 'running' | 'paused' | 'finished'

export type SaveState =
  | 'idle'
  | 'saving'
  | 'running-saved'
  | 'running-local'
  | 'stopped-saved'
  | 'stopped-local'
  | 'finished-saved'
  | 'finished-local'

export type SessionHandle = {
  id: string
  capability: string
}

export type StartedSession = SessionHandle & {
  startedAt: string
  durationSeconds: number
}

export type TimerClient = {
  start: (
    input: SessionHandle & { durationSeconds: number; mode: SessionMode },
    signal: AbortSignal,
  ) => Promise<StartedSession>
  stop: (handle: SessionHandle) => Promise<void>
  read: (handle: SessionHandle, signal: AbortSignal) => Promise<void>
}

export type TimerRunSnapshot = {
  phase: Phase
  save: SaveState
  remaining: number
  deadlineMs: number
}

/** Matches the timer form: 99:59:59. */
const MAX_RUN_SECONDS = 99 * 60 * 60 + 59 * 60 + 59

type Listener = (snapshot: TimerRunSnapshot) => void

type OwedStop = {
  handle: SessionHandle
  kind: 'stopped' | 'finished' | 'release'
  generation: number
  listener: Listener | null
  startedAtMs: number
  retryDelay: number
  timer: ReturnType<typeof setTimeout> | null
}

/**
 * Whole seconds still to show. Ceil keeps the last partial second on screen
 * until the deadline, so the countdown does not finish half a second early.
 */
export function remainingWholeSeconds(deadlineMs: number, nowMs: number): number {
  if (!Number.isFinite(deadlineMs) || !Number.isFinite(nowMs)) return 0
  const left = deadlineMs - nowMs
  if (left <= 0) return 0
  return Math.ceil(left / 1000)
}

export function deadlineFromSession(startedAt: string, durationSeconds: number): number | null {
  if (typeof startedAt !== 'string' || !Number.isInteger(durationSeconds) || durationSeconds < 1) return null
  const started = Date.parse(startedAt)
  if (!Number.isFinite(started)) return null
  return started + durationSeconds * 1000
}

/**
 * When the countdown should reach zero, on the same clock as sentAt/receivedAt.
 * The server's startedAt is trusted only when it falls inside this request's
 * round trip. A client clock that is ahead finishes immediately if that
 * absolute timestamp is used directly, and a client clock that is behind
 * runs long by the same error. A timestamp outside the round trip is skew:
 * the countdown then runs for the full duration from the moment the response
 * arrives, which is the first instant the client knows the server has started.
 * Stopping earlier than that can store a one-second session as zero.
 */
export function deadlineOnClientClock(input: {
  sentAt: number
  receivedAt: number
  startedAt: string
  durationSeconds: number
}): number | null {
  const serverDeadline = deadlineFromSession(input.startedAt, input.durationSeconds)
  if (serverDeadline === null || !Number.isFinite(input.sentAt) || !Number.isFinite(input.receivedAt)) return null
  const durationMs = input.durationSeconds * 1000
  const serverStart = serverDeadline - durationMs
  const sentAt = input.sentAt
  const receivedAt = Math.max(input.receivedAt, sentAt)
  const startOnClient = serverStart < sentAt || serverStart > receivedAt ? receivedAt : serverStart
  return startOnClient + durationMs
}

/**
 * One countdown and the server session that belongs to it.
 * Credentials are minted before the create request, so Stop and unmount can
 * end the session even when the response has not arrived. The clock does not
 * finish until that response has been seen. The server timestamp then only
 * moves the deadline within the measured round trip, so a skewed client
 * clock cannot finish the session early or stretch it. A refused stop is
 * retried, and a create that arrives afterward is stopped, so a rate limit
 * cannot leave that session running.
 */
export class TimerRun {
  private generation = 0
  private mounted = true
  private accepted = false
  private phase: Phase = 'idle'
  private save: SaveState = 'idle'
  private handle: SessionHandle | null = null
  private abort: AbortController | null = null
  private readAbort: AbortController | null = null
  private deadlineMs = 0
  private sentAt = 0
  private remaining = 0
  /** One entry per refused stop. A later run must not replace an earlier one. */
  private owed = new Map<string, OwedStop>()
  private readonly client: TimerClient
  private readonly now: () => number

  constructor(client: TimerClient, now?: () => number) {
    this.client = client
    this.now = now ?? (() => Date.now())
  }

  arm() {
    this.mounted = true
  }

  isRunning() {
    return this.mounted && this.phase === 'running'
  }

  sampleRemaining(now = this.now()) {
    this.remaining = remainingWholeSeconds(this.deadlineMs, now)
    return this.remaining
  }

  /**
   * Move the client deadline later, after the server has accepted the session.
   * Doing it earlier would be overwritten when the response arrives, so this
   * refuses until then. It does not start a second session.
   */
  extend(extraSeconds: number, listener: Listener): boolean {
    if (!this.mounted || this.phase !== 'running' || !this.accepted) return false
    if (!Number.isInteger(extraSeconds) || extraSeconds < 1) return false
    const now = this.now()
    const left = remainingWholeSeconds(this.deadlineMs, now)
    if (left < 1 || left + extraSeconds > MAX_RUN_SECONDS) return false
    this.deadlineMs += extraSeconds * 1000
    this.remaining = remainingWholeSeconds(this.deadlineMs, now)
    this.emit(listener)
    return true
  }

  /**
   * False while create is still in flight. Finishing then would stop the
   * session before the server clock has reached the planned duration.
   */
  shouldFinish(now = this.now()) {
    return this.phase === 'running' && this.accepted && this.deadlineMs > 0 && now >= this.deadlineMs
  }

  /**
   * Continue a session that was already started, after a reload.
   * Does not create a second session.
   */
  adopt(
    input: { handle: SessionHandle; deadlineMs: number; remaining: number },
    listener: Listener,
  ): boolean {
    if (!this.mounted || this.phase === 'running') return false
    if (!Number.isFinite(input.deadlineMs) || input.remaining < 1) return false
    this.generation += 1
    this.accepted = true
    this.phase = 'running'
    this.save = 'running-saved'
    this.handle = input.handle
    this.deadlineMs = input.deadlineMs
    this.remaining = input.remaining
    this.emit(listener)
    return true
  }

  /** The server no longer has this session. Do not send a stop. */
  abandon(listener: Listener) {
    this.generation += 1
    this.abort?.abort()
    this.readAbort?.abort()
    this.handle = null
    this.accepted = false
    this.phase = 'idle'
    this.save = 'idle'
    this.remaining = 0
    this.deadlineMs = 0
    this.emit(listener)
  }

  begin(durationSeconds: number, listener: Listener, mode: SessionMode = 'work') {
    if (!this.mounted || this.phase === 'running') return
    const generation = ++this.generation
    this.accepted = false
    this.phase = 'running'
    this.save = 'saving'
    this.abort?.abort()
    const controller = new AbortController()
    this.abort = controller
    const credentials = createSessionCredentials()
    this.handle = credentials
    this.sentAt = this.now()
    this.deadlineMs = this.sentAt + durationSeconds * 1000
    this.remaining = durationSeconds
    this.emit(listener)

    let pending: Promise<StartedSession>
    try {
      pending = this.client.start({ ...credentials, durationSeconds, mode }, controller.signal)
    } catch (error) {
      pending = Promise.reject(error)
    }
    void pending
      .then((session) => {
        if (this.owed.has(credentials.id)) {
          void this.settleStop(credentials.id)
          return
        }
        if (!this.mounted || this.generation !== generation) return
        this.accepted = true
        const aligned = deadlineOnClientClock({
          sentAt: this.sentAt,
          receivedAt: this.now(),
          startedAt: session.startedAt,
          durationSeconds: session.durationSeconds,
        })
        if (aligned !== null) this.deadlineMs = aligned
        this.remaining = remainingWholeSeconds(this.deadlineMs, this.now())
        if (this.now() >= this.deadlineMs) {
          this.end('finished', listener)
          return
        }
        this.save = 'running-saved'
        this.emit(listener)
        this.readAbort?.abort()
        const readController = new AbortController()
        this.readAbort = readController
        void this.client.read(credentials, readController.signal).catch(() => {})
      })
      .catch(() => {
        if (this.owed.has(credentials.id)) return
        if (!this.mounted || this.generation !== generation) return
        this.accepted = true
        if (this.now() >= this.deadlineMs) {
          this.end('finished', listener)
          return
        }
        this.save = 'running-local'
        this.emit(listener)
      })
  }

  end(kind: 'stopped' | 'finished', listener: Listener) {
    if (this.phase !== 'running') return
    const generation = ++this.generation
    this.abort?.abort()
    this.readAbort?.abort()
    this.phase = kind === 'finished' ? 'finished' : 'paused'
    this.remaining = kind === 'finished' ? 0 : remainingWholeSeconds(this.deadlineMs, this.now())
    const handle = this.handle
    this.handle = null
    this.emit(listener)
    if (!handle) {
      this.save = kind === 'finished' ? 'finished-local' : 'stopped-local'
      this.emit(listener)
      return
    }
    this.trackOwed(handle, kind, generation, listener)
    void this.settleStop(handle.id)
  }

  /** Stop an in-flight session when the page goes away. A later arm() can run again. */
  release() {
    if (!this.mounted && this.handle === null) return
    this.generation += 1
    this.mounted = false
    this.abort?.abort()
    this.readAbort?.abort()
    const handle = this.handle
    this.handle = null
    if (this.phase === 'running') this.phase = 'paused'
    if (!handle) return
    this.trackOwed(handle, 'release', this.generation, null)
    void this.settleStop(handle.id)
  }

  private trackOwed(
    handle: SessionHandle,
    kind: OwedStop['kind'],
    generation: number,
    listener: Listener | null,
  ) {
    const previous = this.owed.get(handle.id)
    if (previous) this.clearTimer(previous)
    this.owed.set(handle.id, {
      handle,
      kind,
      generation,
      listener,
      startedAtMs: 0,
      retryDelay: 100,
      timer: null,
    })
  }

  /**
   * A stop that is refused, including 429, has not cancelled the session.
   * Each owed id retries on its own until that stop sticks or the create
   * window has passed. A later run does not drop an earlier id.
   */
  private async settleStop(id: string) {
    const owed = this.owed.get(id)
    if (!owed) return
    try {
      await this.client.stop(owed.handle)
      if (this.owed.get(id) !== owed) return
      this.clearTimer(owed)
      this.owed.delete(id)
      this.noteStopSaved(owed)
    } catch {
      if (this.owed.get(id) !== owed) return
      this.noteStopMissed(owed)
      this.scheduleStopRetry(owed)
    }
  }

  private noteStopSaved(owed: OwedStop) {
    if (owed.kind === 'release' || !this.mounted || this.generation !== owed.generation) return
    if (!owed.listener) return
    this.save = owed.kind === 'finished' ? 'finished-saved' : 'stopped-saved'
    this.emit(owed.listener)
  }

  private noteStopMissed(owed: OwedStop) {
    if (owed.kind === 'release' || !this.mounted || this.generation !== owed.generation) return
    if (!owed.listener) return
    this.save = owed.kind === 'finished' ? 'finished-local' : 'stopped-local'
    this.emit(owed.listener)
  }

  private scheduleStopRetry(owed: OwedStop) {
    this.clearTimer(owed)
    if (this.owed.get(owed.handle.id) !== owed) return
    if (owed.startedAtMs === 0) owed.startedAtMs = Date.now()
    if (Date.now() - owed.startedAtMs > 30_000) return
    const delay = owed.retryDelay
    owed.retryDelay = Math.min(owed.retryDelay * 2, 4_000)
    const timer = setTimeout(() => {
      owed.timer = null
      if (this.owed.get(owed.handle.id) !== owed) return
      void this.settleStop(owed.handle.id)
    }, delay)
    owed.timer = timer
    ;(timer as { unref?: () => void }).unref?.()
  }

  private clearTimer(owed: OwedStop) {
    if (owed.timer !== null) {
      clearTimeout(owed.timer)
      owed.timer = null
    }
  }

  private emit(listener: Listener) {
    if (!this.mounted) return
    listener({
      phase: this.phase,
      save: this.save,
      remaining: this.remaining,
      deadlineMs: this.deadlineMs,
    })
  }
}
