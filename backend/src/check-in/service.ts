import { randomUUID } from 'node:crypto'

import { UniqueConstraintError } from '../storage/errors.js'
import { clampToServerNow, parseSave, type Energy, type Mood, type SaveInput } from './domain.js'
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
    readonly code: 'invalid_body' | 'not_found' | 'conflict',
    message: string,
    readonly view?: CheckInView,
  ) {
    super(message)
    this.name = 'CheckInError'
  }
}

export type SavedCheckIn = {
  created: boolean
  /** True when the account copy stayed and the device copy was not applied. */
  kept: boolean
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
 * A live save from the current app has no base version. Create and edit both
 * stamp the server clock.
 * A phone copy sends baseUpdatedAt, the server time its edit was based on.
 * The write lands only when the row still has that exact time. Otherwise the
 * server copy is returned and the phone copy is not applied. Phone clocks are
 * not compared. The same words are left untouched.
 * Someone else's id is a conflict. A second save never deletes the row.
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
      const updatedAt = clock.toISOString()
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
      return { created: true, kept: false, view: toView(row) }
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
  if (sameContent(existing, input)) return { created: false, kept: false, view: toView(existing) }
  // A phone copy names the server time it was based on. Without that, or when
  // the row has moved on, the account copy stays. Live saves send neither time.
  // Both values are normalised ISO-8601 UTC, so equality is the exact version.
  const phoneCopy = input.baseUpdatedAt !== null || input.updatedAt !== null || input.sentAt !== null
  if (phoneCopy && input.baseUpdatedAt !== existing.updatedAt) {
    throw new CheckInError(409, 'conflict', CHANGED, toView(existing))
  }

  return applyUpdate(repository, studentId, existing, input, {
    ...existing,
    energy: input.energy,
    mood: input.mood,
    note: input.note,
    updatedAt: clock.toISOString(),
  })
}

function applyUpdate(
  repository: CheckInRepository,
  studentId: string,
  existing: CheckInRow,
  input: SaveInput,
  next: CheckInRow,
): SavedCheckIn {
  if (repository.update(next, existing.updatedAt)) return { created: false, kept: false, view: toView(next) }
  const current = repository.find(studentId, existing.id)
  if (current && sameContent(current, input)) return { created: false, kept: false, view: toView(current) }
  if (current) throw new CheckInError(409, 'conflict', CHANGED, toView(current))
  throw new CheckInError(409, 'conflict', CONFLICT)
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
