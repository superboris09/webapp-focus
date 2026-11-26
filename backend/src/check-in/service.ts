import { randomUUID } from 'node:crypto'

import { UniqueConstraintError } from '../storage/errors.js'
import { CHECK_IN_INVALID, clampToServerNow, parseSave, type Energy, type Mood, type SaveInput } from './domain.js'
import type { CheckInRepository, CheckInRow } from './repository.js'

export type CheckInView = {
  id: string
  energy: Energy
  mood: Mood | null
  note: string | null
  createdAt: string
  updatedAt: string
}

export class CheckInError extends Error {
  constructor(
    readonly status: 400 | 404 | 409,
    readonly code: 'invalid_body' | 'not_found' | 'conflict' | 'changed',
    message: string,
    readonly view?: CheckInView,
  ) {
    super(message)
    this.name = 'CheckInError'
  }
}

export type SavedCheckIn = {
  created: boolean
  view: CheckInView
}

export type CheckInService = {
  list(studentId: string): CheckInView[]
  save(studentId: string, body: unknown): SavedCheckIn
}

const CONFLICT = 'That check-in could not be saved. It is still here.'
const CHANGED = 'That check-in was changed somewhere else. This copy was not saved.'

/**
 * One student's check-ins.
 * A live save from the current app omits baseUpdatedAt. Create and edit both
 * stamp a server version that is strictly later than the row's previous one.
 * A phone copy includes baseUpdatedAt. The write lands only when the row still
 * has that exact version. Otherwise the current row is returned as 'changed'.
 * The same words are left untouched. Someone else's id is a conflict with no row.
 * A second save never deletes the row.
 */
export function createCheckInService(
  repository: CheckInRepository,
  now: () => Date = () => new Date(),
): CheckInService {
  return {
    list(studentId) {
      return repository.list(studentId).map(toView)
    },

    save(studentId, body) {
      const clock = now()
      const parsed = parseSave(body)
      if (!parsed.ok) throw new CheckInError(400, 'invalid_body', parsed.message)
      const input = parsed.value
      const id = input.id ?? randomUUID()
      const existing = repository.findAny(id)
      if (existing) return keepOrUpdate(repository, studentId, existing, input, clock)

      const nowMs = clock.getTime()
      const updatedAt = nextVersion(null, clock)
      let createdAt = input.createdAt ? clampToServerNow(Date.parse(input.createdAt), nowMs) : updatedAt
      // Both are normalised ISO-8601 UTC, so text order is time order.
      if (updatedAt < createdAt) createdAt = updatedAt
      const row: CheckInRow = {
        id,
        studentId,
        energy: input.energy,
        mood: input.mood,
        note: input.note,
        createdAt,
        updatedAt,
      }
      try {
        repository.insert(row)
      } catch (error) {
        if (error instanceof UniqueConstraintError) {
          const winner = repository.findAny(id)
          if (winner) return keepOrUpdate(repository, studentId, winner, input, clock)
          throw new CheckInError(409, 'conflict', CONFLICT)
        }
        throw error
      }
      return { created: true, view: toView(row) }
    },
  }
}

function keepOrUpdate(
  repository: CheckInRepository,
  studentId: string,
  existing: CheckInRow,
  input: SaveInput,
  clock: Date,
): SavedCheckIn {
  if (existing.studentId !== studentId) throw new CheckInError(409, 'conflict', CONFLICT)
  if (sameContent(existing, input)) return { created: false, view: toView(existing) }
  if (input.phoneCopy && input.baseUpdatedAt === null) {
    throw new CheckInError(400, 'invalid_body', CHECK_IN_INVALID)
  }
  // Both values are normalised ISO-8601 UTC, so equality is that exact version.
  if (input.phoneCopy && input.baseUpdatedAt !== existing.updatedAt) {
    throw new CheckInError(409, 'changed', CHANGED, toView(existing))
  }

  return applyUpdate(repository, studentId, existing, input, {
    ...existing,
    energy: input.energy,
    mood: input.mood,
    note: input.note,
    updatedAt: nextVersion(existing.updatedAt, clock),
  })
}

function applyUpdate(
  repository: CheckInRepository,
  studentId: string,
  existing: CheckInRow,
  input: SaveInput,
  next: CheckInRow,
): SavedCheckIn {
  if (repository.update(next, existing.updatedAt)) return { created: false, view: toView(next) }
  const current = repository.find(studentId, existing.id)
  if (current && sameContent(current, input)) return { created: false, view: toView(current) }
  if (current) throw new CheckInError(409, 'changed', CHANGED, toView(current))
  throw new CheckInError(409, 'conflict', CONFLICT)
}

/** A version later than the row's current one, even when the clock repeats or steps back. */
function nextVersion(existing: string | null, now: Date): string {
  const nowMs = now.getTime()
  const existingMs = existing === null ? Number.NEGATIVE_INFINITY : Date.parse(existing)
  const nextMs = Math.max(nowMs, Number.isFinite(existingMs) ? existingMs + 1 : nowMs)
  return new Date(nextMs).toISOString()
}

function sameContent(existing: CheckInRow, input: SaveInput): boolean {
  return existing.energy === input.energy && existing.mood === input.mood && existing.note === input.note
}

function toView(row: CheckInRow): CheckInView {
  return {
    id: row.id,
    energy: row.energy,
    mood: row.mood,
    note: row.note,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}
