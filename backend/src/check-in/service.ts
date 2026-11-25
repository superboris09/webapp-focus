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
 * A device copy carries updatedAt and, when it knows, sentAt. The server shifts
 * updatedAt by how far sentAt is from the server clock, then keeps the newer
 * copy. The stored time is never later than the server clock. An equal time
 * counts as the same copy only when the energy, mood, and note match.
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
      const createdAt = clampToServerNow(Date.parse(input.createdAt ?? clock.toISOString()), nowMs)
      let updatedAt = correctedUpdatedAt(input, nowMs)
      // Both are normalised ISO-8601 UTC, so text order is time order.
      if (updatedAt < createdAt) updatedAt = createdAt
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
  const nowMs = clock.getTime()
  if (!input.updatedAt) {
    return applyUpdate(repository, studentId, existing, {
      ...existing,
      energy: input.energy,
      mood: input.mood,
      note: input.note,
      updatedAt: clock.toISOString(),
    })
  }

  const deviceAt = correctedUpdatedAt(input, nowMs)
  const serverAt = clampToServerNow(Date.parse(existing.updatedAt), nowMs)
  const same = sameContent(existing, input)
  // Normalised ISO-8601 UTC text sorts in time order.
  if (serverAt > deviceAt) return { created: false, kept: true, view: toView(existing) }
  if (serverAt === deviceAt) return { created: false, kept: !same, view: toView(existing) }

  return applyUpdate(repository, studentId, existing, {
    ...existing,
    energy: input.energy,
    mood: input.mood,
    note: input.note,
    updatedAt: deviceAt,
  })
}

function applyUpdate(
  repository: CheckInRepository,
  studentId: string,
  existing: CheckInRow,
  next: CheckInRow,
): SavedCheckIn {
  if (repository.update(next, existing.updatedAt)) return { created: false, kept: false, view: toView(next) }
  const current = repository.find(studentId, existing.id)
  if (current && current.updatedAt >= next.updatedAt) return { created: false, kept: true, view: toView(current) }
  throw new CheckInError(409, 'conflict', CONFLICT)
}

function sameContent(existing: CheckInRow, input: SaveInput): boolean {
  return existing.energy === input.energy && existing.mood === input.mood && existing.note === input.note
}

/**
 * Shift the phone's edit time by how far its clock (`sentAt`) disagrees with
 * the server, then clamp so the result is not after the server clock.
 * Without `sentAt`, a future stamp is simply clamped to the server clock.
 */
function correctedUpdatedAt(input: SaveInput, nowMs: number): string {
  if (!input.updatedAt) return new Date(nowMs).toISOString()
  const updatedMs = Date.parse(input.updatedAt)
  const sentMs = input.sentAt ? Date.parse(input.sentAt) : Number.NaN
  const corrected = Number.isFinite(sentMs) ? updatedMs - (sentMs - nowMs) : updatedMs
  return clampToServerNow(corrected, nowMs)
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
