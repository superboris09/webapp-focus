import { isFocusSessionMode, MAX_DURATION_SECONDS, MIN_DURATION_SECONDS } from './focus-session.js'
import type { FocusSessionRow } from './repository.js'

const INVALID = 'focus session file is invalid'

/** Parse the version-1 JSON document previously stored at `focus-sessions.json`. */
export function parseLegacyFocusSessionDocument(raw: string): FocusSessionRow[] {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw) as unknown
  } catch {
    throw new Error(INVALID)
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error(INVALID)
  const version = readOwn(parsed, 'version')
  const rows = readOwn(parsed, 'sessions')
  if (version !== 1 || !Array.isArray(rows)) throw new Error(INVALID)

  const sessions: FocusSessionRow[] = []
  const seen = new Set<string>()
  for (const row of rows) {
    const session = parseRow(row)
    if (seen.has(session.id)) throw new Error(INVALID)
    seen.add(session.id)
    sessions.push(session)
  }
  return sessions
}

function parseRow(row: unknown): FocusSessionRow {
  if (!row || typeof row !== 'object' || Array.isArray(row)) throw new Error(INVALID)
  const id = readString(row, 'id')
  const mode = readOwn(row, 'mode')
  const durationSeconds = readOwn(row, 'durationSeconds')
  const startedAt = parseDate(readOwn(row, 'startedAt'))
  const status = readOwn(row, 'status')
  const stoppedAtValue = readOwn(row, 'stoppedAt')
  const elapsedSeconds = readOwn(row, 'elapsedSeconds')
  const studentValue = readOwn(row, 'studentId')

  if (!id || !startedAt) throw new Error(INVALID)
  if (!isFocusSessionMode(mode)) throw new Error(INVALID)
  if (typeof durationSeconds !== 'number' || !isValidDuration(durationSeconds)) throw new Error(INVALID)
  if (status !== 'running' && status !== 'stopped') throw new Error(INVALID)

  const stoppedAt = stoppedAtValue === null ? null : parseDate(stoppedAtValue)
  if (stoppedAtValue !== null && !stoppedAt) throw new Error(INVALID)

  const elapsed = parseElapsed(elapsedSeconds)
  if (status === 'running' && (stoppedAt !== null || elapsed !== null)) throw new Error(INVALID)
  if (status === 'stopped' && (stoppedAt === null || elapsed === null)) throw new Error(INVALID)

  let studentId: string | null
  if (studentValue === null) studentId = null
  else if (typeof studentValue === 'string' && studentValue.length > 0) studentId = studentValue
  else throw new Error(INVALID)

  return {
    id,
    mode,
    durationSeconds,
    startedAt: startedAt.toISOString(),
    status,
    stoppedAt: stoppedAt ? stoppedAt.toISOString() : null,
    elapsedSeconds: elapsed,
    studentId,
    capabilityHash: null,
    stopReason: null,
    resumeGeneration: 0,
    pageTrack: null,
    moduleId: null,
    taskId: null,
  }
}

function isValidDuration(value: number): boolean {
  return Number.isInteger(value) && value >= MIN_DURATION_SECONDS && value <= MAX_DURATION_SECONDS
}

function parseElapsed(value: unknown): number | null {
  if (value === null) return null
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) throw new Error(INVALID)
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
