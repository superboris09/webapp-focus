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
 * A device copy carries updatedAt and a fresh sentAt. The server moves that
 * edit time backward when the phone clock is ahead, and never forward, so a
 * delayed retry cannot look newer. The same words are left untouched.
 * The stored time is never later than the server clock.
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
      const createdAt = input.createdAt
        ? correctedInstant(input.createdAt, input.sentAt, nowMs)
        : clock.toISOString()
      let updatedAt = input.updatedAt ? correctedInstant(input.updatedAt, input.sentAt, nowMs) : clock.toISOString()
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

  if (sameContent(existing, input)) return { created: false, kept: false, view: toView(existing) }

  const deviceAt = correctedInstant(input.updatedAt, input.sentAt, nowMs)
  const serverAt = clampToServerNow(Date.parse(existing.updatedAt), nowMs)
  // Normalised ISO-8601 UTC text sorts in time order.
  if (serverAt > deviceAt) return { created: false, kept: true, view: toView(existing) }
  if (serverAt === deviceAt) return { created: false, kept: true, view: toView(existing) }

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
 * Move a phone stamp backward by how far `sentAt` is ahead of the server.
 * The result is never later than the original stamp or the server clock, so a
 * retry that reuses an old sentAt cannot look newer than the edit it names.
 * Clients must refresh sentAt on every send.
 */
function correctedInstant(stamp: string, sentAt: string | null, nowMs: number): string {
  const stampMs = Date.parse(stamp)
  let corrected = stampMs
  if (sentAt) {
    const sentMs = Date.parse(sentAt)
    if (Number.isFinite(sentMs)) corrected = Math.min(stampMs, stampMs - (sentMs - nowMs))
  }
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
