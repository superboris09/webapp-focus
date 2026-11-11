import { randomUUID } from 'node:crypto'

import type { FocusSessionRepository, FocusSessionRow } from './repository'

export type FocusSessionStatus = 'running' | 'stopped'
export type FocusSessionMode = 'work' | 'pause'
export type FocusSessionRange = 'week' | 'month'

export type RunningFocusSession = {
  id: string
  mode: FocusSessionMode
  durationSeconds: number
  startedAt: string
  status: 'running'
}

export type StoppedFocusSession = {
  id: string
  mode: FocusSessionMode
  status: 'stopped'
  elapsedSeconds: number
}

export type FocusSessionSnapshot = {
  id: string
  mode: FocusSessionMode
  durationSeconds: number
  startedAt: string
  status: FocusSessionStatus
  remainingSeconds: number
}

export type FocusSessionHistoryItem = {
  id: string
  mode: FocusSessionMode
  durationSeconds: number
  elapsedSeconds: number
  startedAt: string
  stoppedAt: string | null
  status: FocusSessionStatus
}

/** Matches the timer inputs: at least one second, at most 99:59:59. */
export const MIN_DURATION_SECONDS = 1
export const MAX_DURATION_SECONDS = 99 * 60 * 60 + 59 * 60 + 59

const WEEK_MS = 7 * 24 * 60 * 60 * 1000
const MONTH_MS = 30 * 24 * 60 * 60 * 1000

export type FocusSessionContext = {
  now?: Date
  studentId?: string | null
  mode?: FocusSessionMode
}

export type FocusSessionErrorCode = 'invalid_duration' | 'invalid_mode' | 'not_found'

export class FocusSessionError extends Error {
  constructor(readonly code: FocusSessionErrorCode) {
    super(code)
    this.name = 'FocusSessionError'
  }
}

export function isFocusSessionMode(value: unknown): value is FocusSessionMode {
  return value === 'work' || value === 'pause'
}

export type FocusSessionStore = {
  startFocusSession(durationSeconds: number, context?: FocusSessionContext): RunningFocusSession
  endFocusSession(id: string, context?: FocusSessionContext): StoppedFocusSession
  getFocusSession(id: string, context?: FocusSessionContext): FocusSessionSnapshot
  listFocusSessions(range: FocusSessionRange, studentId: string, now?: Date): FocusSessionHistoryItem[]
}

/**
 * Focus timers for one repository. A row started while a student is signed in
 * stores that student's id. Other students get the same not-found result as a
 * missing id. An anonymous row stays unattached. History lists never include
 * anonymous rows. Remaining time is derived from startedAt when a running
 * session is read. Nothing ticks in the background.
 */
export function createFocusSessions(repo: FocusSessionRepository): FocusSessionStore {
  return {
    startFocusSession(durationSeconds, context = {}) {
      if (!isValidDuration(durationSeconds)) throw new FocusSessionError('invalid_duration')
      const mode = resolveMode(context.mode)
      const session: FocusSessionRow = {
        id: randomUUID(),
        mode,
        durationSeconds,
        startedAt: (context.now ?? new Date()).toISOString(),
        status: 'running',
        stoppedAt: null,
        elapsedSeconds: null,
        studentId: context.studentId ?? null,
      }
      repo.insert(session)
      return toRunning(session)
    },

    endFocusSession(id, context = {}) {
      return repo.transaction(() => {
        const session = requireSession(repo, id, context.studentId ?? null)
        if (session.status === 'stopped') return toStopped(session)
        const now = context.now ?? new Date()
        const elapsedSeconds = elapsedWholeSeconds(session.startedAt, now)
        const stoppedAt = now.toISOString()
        const changes = repo.markStopped(session.id, stoppedAt, elapsedSeconds)
        if (changes === 0) {
          const again = requireSession(repo, id, context.studentId ?? null)
          if (again.status === 'stopped') return toStopped(again)
          throw new Error('focus session stop did not persist')
        }
        return { id: session.id, mode: session.mode, status: 'stopped' as const, elapsedSeconds }
      })
    },

    getFocusSession(id, context = {}) {
      const session = requireSession(repo, id, context.studentId ?? null)
      const now = context.now ?? new Date()
      return {
        id: session.id,
        mode: session.mode,
        durationSeconds: session.durationSeconds,
        startedAt: session.startedAt,
        status: session.status,
        remainingSeconds: remainingSeconds(session, now),
      }
    },

    listFocusSessions(range, studentId, now = new Date()) {
      const cutoff = new Date(now.getTime() - (range === 'week' ? WEEK_MS : MONTH_MS)).toISOString()
      return repo
        .listByStudentSince(studentId, cutoff)
        .sort((a, b) => b.startedAt.localeCompare(a.startedAt) || a.id.localeCompare(b.id))
        .map((session) => toHistory(session, now))
    },
  }
}

/** Every focus session this student owns, with elapsed time filled in for a running row. */
export function listOwnedFocusHistory(
  repo: FocusSessionRepository,
  studentId: string,
  now = new Date(),
): FocusSessionHistoryItem[] {
  return repo
    .listByStudent(studentId)
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt) || a.id.localeCompare(b.id))
    .map((session) => toHistory(session, now))
}

function requireSession(
  repo: FocusSessionRepository,
  id: string,
  studentId: string | null,
): FocusSessionRow {
  const session = repo.findById(id)
  if (!session || (session.studentId !== null && session.studentId !== studentId)) {
    throw new FocusSessionError('not_found')
  }
  return session
}

function resolveMode(mode: FocusSessionMode | undefined): FocusSessionMode {
  if (mode === undefined) return 'work'
  if (!isFocusSessionMode(mode)) throw new FocusSessionError('invalid_mode')
  return mode
}

function toRunning(session: FocusSessionRow): RunningFocusSession {
  return {
    id: session.id,
    mode: session.mode,
    durationSeconds: session.durationSeconds,
    startedAt: session.startedAt,
    status: 'running',
  }
}

function toStopped(session: FocusSessionRow): StoppedFocusSession {
  return {
    id: session.id,
    mode: session.mode,
    status: 'stopped',
    elapsedSeconds: session.elapsedSeconds ?? 0,
  }
}

function toHistory(session: FocusSessionRow, now: Date): FocusSessionHistoryItem {
  return {
    id: session.id,
    mode: session.mode,
    durationSeconds: session.durationSeconds,
    elapsedSeconds:
      session.status === 'stopped'
        ? (session.elapsedSeconds ?? 0)
        : elapsedWholeSeconds(session.startedAt, now),
    startedAt: session.startedAt,
    stoppedAt: session.stoppedAt,
    status: session.status,
  }
}

function isValidDuration(value: number): boolean {
  return Number.isInteger(value) && value >= MIN_DURATION_SECONDS && value <= MAX_DURATION_SECONDS
}

function elapsedWholeSeconds(startedAt: string, now: Date): number {
  const elapsed = Math.floor((now.getTime() - Date.parse(startedAt)) / 1000)
  return elapsed > 0 ? elapsed : 0
}

function remainingSeconds(session: FocusSessionRow, now: Date): number {
  if (session.status === 'stopped') return 0
  const left = session.durationSeconds - elapsedWholeSeconds(session.startedAt, now)
  return left > 0 ? left : 0
}
