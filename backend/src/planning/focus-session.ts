import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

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

type StoredFocusSession = {
  id: string
  mode: FocusSessionMode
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

const WEEK_MS = 7 * 24 * 60 * 60 * 1000
const MONTH_MS = 30 * 24 * 60 * 60 * 1000

export type FocusSessionContext = {
  now?: Date
  studentId?: string | null
  mode?: FocusSessionMode
}

/**
 * JSON file for this process. There is no separate database service.
 * A restart reloads these rows. Login accounts stay in memory, so a saved
 * student id matches again only when that same id is signed in.
 *
 * A row started while a student is signed in stores that student's id.
 * Other students get the same not-found result as a missing id.
 * An anonymous row stays unattached and can be read or stopped by id.
 * History lists never include anonymous rows.
 */
export const FOCUS_SESSION_FILE = process.env.FOCUS_SESSION_FILE ?? join(
  dirname(fileURLToPath(import.meta.url)),
  '../../data/focus-sessions.json',
)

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

export function openFocusSessionStore(filePath: string): FocusSessionStore {
  const sessions = load(filePath)

  return {
    startFocusSession(durationSeconds, context = {}) {
      if (!isValidDuration(durationSeconds)) throw new FocusSessionError('invalid_duration')
      const mode = resolveMode(context.mode)
      const session: StoredFocusSession = {
        id: randomUUID(),
        mode,
        durationSeconds,
        startedAt: context.now ?? new Date(),
        status: 'running',
        stoppedAt: null,
        elapsedSeconds: null,
        studentId: context.studentId ?? null,
      }
      sessions.set(session.id, session)
      try {
        save(filePath, sessions)
      } catch (error) {
        sessions.delete(session.id)
        throw error
      }
      return toRunning(session)
    },

    endFocusSession(id, context = {}) {
      const session = requireSession(sessions, id, context.studentId ?? null)
      if (session.status === 'stopped') return toStopped(session)

      const previous = {
        status: session.status,
        stoppedAt: session.stoppedAt,
        elapsedSeconds: session.elapsedSeconds,
      }
      const now = context.now ?? new Date()
      session.status = 'stopped'
      session.stoppedAt = now
      session.elapsedSeconds = elapsedWholeSeconds(session.startedAt, now)
      try {
        save(filePath, sessions)
      } catch (error) {
        session.status = previous.status
        session.stoppedAt = previous.stoppedAt
        session.elapsedSeconds = previous.elapsedSeconds
        throw error
      }
      return toStopped(session)
    },

    getFocusSession(id, context = {}) {
      const session = requireSession(sessions, id, context.studentId ?? null)
      const now = context.now ?? new Date()
      return {
        id: session.id,
        mode: session.mode,
        durationSeconds: session.durationSeconds,
        startedAt: session.startedAt.toISOString(),
        status: session.status,
        remainingSeconds: remainingSeconds(session, now),
      }
    },

    listFocusSessions(range, studentId, now = new Date()) {
      const cutoff = now.getTime() - (range === 'week' ? WEEK_MS : MONTH_MS)
      return [...sessions.values()]
        .filter((session) => session.studentId === studentId && session.startedAt.getTime() >= cutoff)
        .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime() || a.id.localeCompare(b.id))
        .map((session) => toHistory(session, now))
    },
  }
}

const defaultStore = openFocusSessionStore(FOCUS_SESSION_FILE)

export function startFocusSession(
  durationSeconds: number,
  context: FocusSessionContext = {},
): RunningFocusSession {
  return defaultStore.startFocusSession(durationSeconds, context)
}

/**
 * Stop is idempotent. A session that is already stopped returns the elapsed
 * time captured on the first stop, with status 200 at the HTTP edge.
 */
export function endFocusSession(id: string, context: FocusSessionContext = {}): StoppedFocusSession {
  return defaultStore.endFocusSession(id, context)
}

/**
 * Remaining time is derived from startedAt and the clock at read time.
 * Nothing ticks in the background. A running session whose time is up stays
 * "running" with remainingSeconds 0 until EndFocusSession.
 */
export function getFocusSession(id: string, context: FocusSessionContext = {}): FocusSessionSnapshot {
  return defaultStore.getFocusSession(id, context)
}

/**
 * `week` is a rolling 7 days and `month` is a rolling 30 days, measured from
 * startedAt. Only rows for this student are returned.
 */
export function listFocusSessions(
  range: FocusSessionRange,
  studentId: string,
  now = new Date(),
): FocusSessionHistoryItem[] {
  return defaultStore.listFocusSessions(range, studentId, now)
}

function requireSession(
  sessions: Map<string, StoredFocusSession>,
  id: string,
  studentId: string | null,
): StoredFocusSession {
  const session = sessions.get(id)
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

function toRunning(session: StoredFocusSession): RunningFocusSession {
  return {
    id: session.id,
    mode: session.mode,
    durationSeconds: session.durationSeconds,
    startedAt: session.startedAt.toISOString(),
    status: 'running',
  }
}

function toStopped(session: StoredFocusSession): StoppedFocusSession {
  return {
    id: session.id,
    mode: session.mode,
    status: 'stopped',
    elapsedSeconds: session.elapsedSeconds ?? 0,
  }
}

function toHistory(session: StoredFocusSession, now: Date): FocusSessionHistoryItem {
  return {
    id: session.id,
    mode: session.mode,
    durationSeconds: session.durationSeconds,
    elapsedSeconds:
      session.status === 'stopped' ? (session.elapsedSeconds ?? 0) : elapsedWholeSeconds(session.startedAt, now),
    startedAt: session.startedAt.toISOString(),
    stoppedAt: session.stoppedAt ? session.stoppedAt.toISOString() : null,
    status: session.status,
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
  if (session.status === 'stopped') return 0
  const left = session.durationSeconds - elapsedWholeSeconds(session.startedAt, now)
  return left > 0 ? left : 0
}

function load(filePath: string): Map<string, StoredFocusSession> {
  if (!existsSync(filePath)) return new Map()
  let parsed: unknown
  try {
    parsed = JSON.parse(readFileSync(filePath, 'utf8')) as unknown
  } catch {
    throw new Error('focus session file is invalid')
  }
  return parseStore(parsed)
}

function save(filePath: string, sessions: Map<string, StoredFocusSession>): void {
  const payload = JSON.stringify(
    {
      version: 1,
      sessions: [...sessions.values()].map(toRow),
    },
    null,
    2,
  )
  mkdirSync(dirname(filePath), { recursive: true })
  const temporary = `${filePath}.${process.pid}.tmp`
  writeFileSync(temporary, payload)
  renameSync(temporary, filePath)
}

function toRow(session: StoredFocusSession) {
  return {
    id: session.id,
    mode: session.mode,
    durationSeconds: session.durationSeconds,
    startedAt: session.startedAt.toISOString(),
    status: session.status,
    stoppedAt: session.stoppedAt ? session.stoppedAt.toISOString() : null,
    elapsedSeconds: session.elapsedSeconds,
    studentId: session.studentId,
  }
}

function parseStore(parsed: unknown): Map<string, StoredFocusSession> {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('focus session file is invalid')
  }
  const version = readOwn(parsed, 'version')
  const rows = readOwn(parsed, 'sessions')
  if (version !== 1 || !Array.isArray(rows)) throw new Error('focus session file is invalid')

  const sessions = new Map<string, StoredFocusSession>()
  for (const row of rows) {
    const session = parseRow(row)
    if (sessions.has(session.id)) throw new Error('focus session file is invalid')
    sessions.set(session.id, session)
  }
  return sessions
}

function parseRow(row: unknown): StoredFocusSession {
  if (!row || typeof row !== 'object' || Array.isArray(row)) throw new Error('focus session file is invalid')
  const id = readString(row, 'id')
  const mode = readOwn(row, 'mode')
  const durationSeconds = readOwn(row, 'durationSeconds')
  const startedAt = parseDate(readOwn(row, 'startedAt'))
  const status = readOwn(row, 'status')
  const stoppedAtValue = readOwn(row, 'stoppedAt')
  const elapsedSeconds = readOwn(row, 'elapsedSeconds')
  const studentValue = readOwn(row, 'studentId')

  if (!id || !isFocusSessionMode(mode) || !startedAt) throw new Error('focus session file is invalid')
  if (typeof durationSeconds !== 'number' || !isValidDuration(durationSeconds)) {
    throw new Error('focus session file is invalid')
  }
  if (status !== 'running' && status !== 'stopped') throw new Error('focus session file is invalid')

  const stoppedAt = stoppedAtValue === null ? null : parseDate(stoppedAtValue)
  if (stoppedAtValue !== null && !stoppedAt) throw new Error('focus session file is invalid')

  const elapsed = parseElapsed(elapsedSeconds)
  if (status === 'running' && (stoppedAt !== null || elapsed !== null)) {
    throw new Error('focus session file is invalid')
  }
  if (status === 'stopped' && (stoppedAt === null || elapsed === null)) {
    throw new Error('focus session file is invalid')
  }

  let studentId: string | null
  if (studentValue === null) studentId = null
  else if (typeof studentValue === 'string' && studentValue.length > 0) studentId = studentValue
  else throw new Error('focus session file is invalid')

  return {
    id,
    mode,
    durationSeconds,
    startedAt,
    status,
    stoppedAt,
    elapsedSeconds: elapsed,
    studentId,
  }
}

function parseElapsed(value: unknown): number | null {
  if (value === null) return null
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new Error('focus session file is invalid')
  }
  return value
}

function parseDate(value: unknown): Date | null {
  if (typeof value !== 'string') return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return date
}

function readString(row: object, key: string): string | null {
  const value = readOwn(row, key)
  return typeof value === 'string' && value.length > 0 ? value : null
}

function readOwn(row: object, key: string): unknown {
  if (!Object.hasOwn(row, key)) return undefined
  return (row as Record<string, unknown>)[key]
}
