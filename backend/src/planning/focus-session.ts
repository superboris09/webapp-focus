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
}

const MIN_DURATION_SECONDS = 1
const MAX_DURATION_SECONDS = 86_400

/**
 * Process-local rows. A restart drops every session.
 * There is no database in this slice.
 *
 * Each row will later belong to the logged-in student. There is no auth yet,
 * so a session is reachable by anyone who knows its id.
 */
const sessions = new Map<string, StoredFocusSession>()

export type FocusSessionErrorCode = 'invalid_duration' | 'not_found' | 'already_stopped'

export class FocusSessionError extends Error {
  constructor(readonly code: FocusSessionErrorCode) {
    super(code)
    this.name = 'FocusSessionError'
  }
}

export function startFocusSession(durationSeconds: number, now = new Date()): RunningFocusSession {
  if (!isValidDuration(durationSeconds)) {
    throw new FocusSessionError('invalid_duration')
  }

  const session: StoredFocusSession = {
    id: randomUUID(),
    durationSeconds,
    startedAt: now,
    status: 'running',
    stoppedAt: null,
  }
  sessions.set(session.id, session)

  return toRunning(session)
}

export function endFocusSession(id: string, now = new Date()): StoppedFocusSession {
  const session = sessions.get(id)
  if (!session) {
    throw new FocusSessionError('not_found')
  }
  if (session.status === 'stopped') {
    throw new FocusSessionError('already_stopped')
  }

  session.status = 'stopped'
  session.stoppedAt = now

  return {
    id: session.id,
    status: 'stopped',
    elapsedSeconds: elapsedWholeSeconds(session.startedAt, now),
  }
}

/**
 * Remaining time is derived from startedAt and the clock at read time.
 * Nothing ticks in the background. A running session whose time is up stays
 * "running" with remainingSeconds 0 until EndFocusSession.
 */
export function getFocusSession(id: string, now = new Date()): FocusSessionSnapshot {
  const session = sessions.get(id)
  if (!session) {
    throw new FocusSessionError('not_found')
  }

  return {
    id: session.id,
    durationSeconds: session.durationSeconds,
    startedAt: session.startedAt.toISOString(),
    status: session.status,
    remainingSeconds: remainingSeconds(session, now),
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
