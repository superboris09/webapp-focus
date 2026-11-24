import { randomUUID } from 'node:crypto'

import { UniqueConstraintError } from '../storage/errors.js'
import { parseSave, type Energy, type Mood } from './domain.js'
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
  /** True when an older device copy was refused so a newer edit stayed. */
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
 * A live edit has no device time and updates energy, mood, and note.
 * A device copy carries updatedAt. A newer edit on the account is left alone.
 * The same time counts only when energy, mood, and note match.
 * Sending an id someone else owns is a conflict. The row is never deleted by a second save.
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
      const parsed = parseSave(body, now().getTime())
      if (!parsed.ok) throw new CheckInError(400, 'invalid_body', parsed.message)
      const input = parsed.value
      const id = input.id ?? randomUUID()
      const existing = repository.findAny(id)
      if (existing) return keepOrUpdate(repository, studentId, existing, input, now().toISOString())

      const createdAt = input.createdAt ?? now().toISOString()
      const row: CheckInRow = {
        id,
        studentId,
        energy: input.energy,
        mood: input.mood,
        note: input.note,
        createdAt,
        updatedAt: input.updatedAt ?? createdAt,
      }
      try {
        repository.insert(row)
      } catch (error) {
        if (error instanceof UniqueConstraintError) {
          const winner = repository.findAny(id)
          if (winner?.studentId === studentId) return keepOrUpdate(repository, studentId, winner, input, now().toISOString())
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
  input: { energy: CheckInRow['energy']; mood: CheckInRow['mood']; note: string | null; updatedAt: string | null },
  nowIso: string,
): SavedCheckIn {
  if (existing.studentId !== studentId) throw new CheckInError(409, 'conflict', CONFLICT)
  if (input.updatedAt && existing.updatedAt > input.updatedAt) {
    return { created: false, kept: true, view: toView(existing) }
  }
  if (input.updatedAt && existing.updatedAt === input.updatedAt) {
    const same = existing.energy === input.energy && existing.mood === input.mood && existing.note === input.note
    return { created: false, kept: !same, view: toView(existing) }
  }
  const next: CheckInRow = {
    ...existing,
    energy: input.energy,
    mood: input.mood,
    note: input.note,
    updatedAt: input.updatedAt ?? nowIso,
  }
  if (!repository.update(next)) throw new CheckInError(409, 'conflict', CONFLICT)
  return { created: false, kept: false, view: toView(next) }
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
