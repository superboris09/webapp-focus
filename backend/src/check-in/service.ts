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

/**
 * One student's check-ins.
 * A live save has no device time. Create and edit both stamp the server clock.
 * A device copy carries updatedAt. The newer copy wins. A device time ahead of
 * the server clock does not win, and an equal time counts as the same copy only
 * when the energy, mood, and note match. Someone else's id is a conflict.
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
      const parsed = parseSave(body, clock.getTime())
      if (!parsed.ok) throw new CheckInError(400, 'invalid_body', parsed.message)
      const input = parsed.value
      const id = input.id ?? randomUUID()
      const existing = repository.findAny(id)
      if (existing) return keepOrUpdate(repository, studentId, existing, input, clock)

      const createdAt = input.createdAt ?? clock.toISOString()
      const row: CheckInRow = {
        id,
        studentId,
        energy: input.energy,
        mood: input.mood,
        note: input.note,
        createdAt,
        updatedAt: writtenUpdatedAt(input.updatedAt, clock),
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
  const nowMs = clock.getTime()
  if (!input.updatedAt) {
    const next: CheckInRow = {
      ...existing,
      energy: input.energy,
      mood: input.mood,
      note: input.note,
      updatedAt: clock.toISOString(),
    }
    if (!repository.update(next)) throw new CheckInError(409, 'conflict', CONFLICT)
    return { created: false, kept: false, view: toView(next) }
  }

  const claimedMs = Date.parse(input.updatedAt)
  const same = sameContent(existing, input)
  if (claimedMs > nowMs) return { created: false, kept: !same, view: toView(existing) }

  const deviceAt = clampToServerNow(input.updatedAt, nowMs)
  const serverAt = clampToServerNow(existing.updatedAt, nowMs)
  if (serverAt > deviceAt) return { created: false, kept: true, view: toView(existing) }
  if (serverAt === deviceAt) return { created: false, kept: !same, view: toView(existing) }

  const next: CheckInRow = {
    ...existing,
    energy: input.energy,
    mood: input.mood,
    note: input.note,
    updatedAt: deviceAt,
  }
  if (!repository.update(next)) throw new CheckInError(409, 'conflict', CONFLICT)
  return { created: false, kept: false, view: toView(next) }
}

function sameContent(existing: CheckInRow, input: SaveInput): boolean {
  return existing.energy === input.energy && existing.mood === input.mood && existing.note === input.note
}

function writtenUpdatedAt(updatedAt: string | null, clock: Date): string {
  if (!updatedAt) return clock.toISOString()
  return clampToServerNow(updatedAt, clock.getTime())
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
