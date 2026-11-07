import { randomUUID } from 'node:crypto'

export type FocusSessionStatus = 'running' | 'stopped'

export type RunningFocusSession = {
  id: string
  durationSeconds: number
  startedAt: string
  status: 'running'
}

export type StoppedFocusSession = {
  id: string
  status: 'stopped'
  elapsedSeconds: number
}

export type FocusSessionSnapshot = {
  id: string
  durationSeconds: number
  startedAt: string
  status: FocusSessionStatus
  remainingSeconds: number
}

type StoredFocusSession = {
  id: string
  durationSeconds: number
  startedAt: Date
  status: FocusSessionStatus
  stoppedAt: Date | null
  /** Whole seconds captured on the first stop. Repeated stops return this value. */
  elapsedSeconds: number | null
  /** Null when the timer was started without a signed-in student. */
  studentId: string | null
}

/** Matches the timer inputs: at least one second, at most 99:59:59. */
export const MIN_DURATION_SECONDS = 1
export const MAX_DURATION_SECONDS = 99 * 60 * 60 + 59 * 60 + 59

export type FocusSessionContext = {
  now?: Date
  studentId?: string | null
}

/**
 * Process-local rows. A restart drops every session.
 * There is no database in this slice.
 *
 * A row started while a student is signed in stores that student's id.
 * Other students get the same not-found result as a missing id.
 * An anonymous row stays unattached and can be read or stopped by id.
 */
const sessions = new Map<string, StoredFocusSession>()

export type FocusSessionErrorCode = 'invalid_duration' | 'not_found'

export class FocusSessionError extends Error {
  constructor(readonly code: FocusSessionErrorCode) {
    super(code)
    this.name = 'FocusSessionError'
  }
}

export function startFocusSession(
  durationSeconds: number,
  context: FocusSessionContext = {},
): RunningFocusSession {
  if (!isValidDuration(durationSeconds)) {
    throw new FocusSessionError('invalid_duration')
  }

  const session: StoredFocusSession = {
    id: randomUUID(),
    durationSeconds,
    startedAt: context.now ?? new Date(),
    status: 'running',
    stoppedAt: null,
    elapsedSeconds: null,
    studentId: context.studentId ?? null,
  }
  sessions.set(session.id, session)

  return toRunning(session)
}

/**
 * Stop is idempotent. A session that is already stopped returns the elapsed
 * time captured on the first stop, with status 200 at the HTTP edge.
 */
export function endFocusSession(id: string, context: FocusSessionContext = {}): StoppedFocusSession {
  const session = requireSession(id, context.studentId ?? null)
  if (session.status === 'stopped') {
    return toStopped(session)
  }

  const now = context.now ?? new Date()
  session.status = 'stopped'
  session.stoppedAt = now
  session.elapsedSeconds = elapsedWholeSeconds(session.startedAt, now)
  return toStopped(session)
}

/**
 * Remaining time is derived from startedAt and the clock at read time.
 * Nothing ticks in the background. A running session whose time is up stays
 * "running" with remainingSeconds 0 until EndFocusSession.
 */
export function getFocusSession(id: string, context: FocusSessionContext = {}): FocusSessionSnapshot {
  const session = requireSession(id, context.studentId ?? null)
  const now = context.now ?? new Date()

  return {
    id: session.id,
    durationSeconds: session.durationSeconds,
    startedAt: session.startedAt.toISOString(),
    status: session.status,
    remainingSeconds: remainingSeconds(session, now),
  }
}

function requireSession(id: string, studentId: string | null): StoredFocusSession {
  const session = sessions.get(id)
  if (!session || (session.studentId !== null && session.studentId !== studentId)) {
    throw new FocusSessionError('not_found')
  }
  return session
}

function toStopped(session: StoredFocusSession): StoppedFocusSession {
  return {
    id: session.id,
    status: 'stopped',
    elapsedSeconds: session.elapsedSeconds ?? 0,
  }
}

function toRunning(session: StoredFocusSession): RunningFocusSession {
  return {
    id: session.id,
    durationSeconds: session.durationSeconds,
    startedAt: session.startedAt.toISOString(),
    status: 'running',
  }
}

function isValidDuration(value: number): boolean {
  return Number.isInteger(value) && value >= MIN_DURATION_SECONDS && value <= MAX_DURATION_SECONDS
}

function elapsedWholeSeconds(startedAt: Date, now: Date): number {
  const elapsed = Math.floor((now.getTime() - startedAt.getTime()) / 1000)
  return elapsed > 0 ? elapsed : 0
}

function remainingSeconds(session: StoredFocusSession, now: Date): number {
  if (session.status === 'stopped') {
    return 0
  }
  const left = session.durationSeconds - elapsedWholeSeconds(session.startedAt, now)
  return left > 0 ? left : 0
}
