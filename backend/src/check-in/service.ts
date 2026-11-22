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
  view: CheckInView
}

export type CheckInService = {
  list(studentId: string): CheckInView[]
  save(studentId: string, body: unknown): SavedCheckIn
}

const CONFLICT = 'That check-in could not be saved. It is still here.'

/**
 * One student's check-ins.
 * Sending an id you already own updates energy, mood, and note, and keeps the
 * original time. That is how an edit on this account is saved. Sending an id
 * someone else owns is a conflict. The row is never deleted by a second save.
 *
 * A check-in does not store a separate edit time, so this save cannot tell a
 * newer edit from an older device copy. The browser therefore offers a device
 * copy only once, and never offers another person's copy. This update stays
 * as the way an edit on the account itself is stored.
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
      if (existing) {
        if (existing.studentId !== studentId) throw new CheckInError(409, 'conflict', CONFLICT)
        const next: CheckInRow = {
          ...existing,
          energy: input.energy,
          mood: input.mood,
          note: input.note,
        }
        const updated = repository.update(next)
        if (!updated) throw new CheckInError(409, 'conflict', CONFLICT)
        return { created: false, view: toView(next) }
      }

      const row: CheckInRow = {
        id,
        studentId,
        energy: input.energy,
        mood: input.mood,
        note: input.note,
        createdAt: input.createdAt ?? now().toISOString(),
      }
      try {
        repository.insert(row)
      } catch (error) {
        if (error instanceof UniqueConstraintError) {
          const winner = repository.findAny(id)
          if (winner?.studentId === studentId) {
            const next: CheckInRow = {
              ...winner,
              energy: input.energy,
              mood: input.mood,
              note: input.note,
            }
            if (!repository.update(next)) throw new CheckInError(409, 'conflict', CONFLICT)
            return { created: false, view: toView(next) }
          }
          throw new CheckInError(409, 'conflict', CONFLICT)
        }
        throw error
      }
      return { created: true, view: toView(row) }
    },
  }
}

function toView(row: CheckInRow): CheckInView {
  return {
    id: row.id,
    energy: row.energy,
    mood: row.mood,
    note: row.note,
    createdAt: row.createdAt,
  }
}
