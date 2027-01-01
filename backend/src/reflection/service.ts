import { UniqueConstraintError } from '../storage/errors.js'
import {
  BODY_INVALID,
  buildWeekSummary,
  parseReflectionBody,
  parseWeekQuery,
  type ReflectionView,
  type WeekSummary,
} from './domain.js'
import { toReflectionView, type ReflectionRepository, type ReflectionRow } from './repository.js'

export class ReflectionError extends Error {
  constructor(
    readonly status: 400 | 409,
    readonly code: 'invalid_body' | 'conflict',
    message: string,
  ) {
    super(message)
    this.name = 'ReflectionError'
  }
}

export type SavedReflection = {
  created: boolean
  kept: boolean
  view: ReflectionView
}

const CONFLICT = 'That reflection could not be saved. It is still on this page.'
const PAD_MS = 2 * 24 * 60 * 60 * 1000

export type ReflectionService = {
  aggregate(studentId: string, weekStart: unknown, timeZone: unknown): WeekSummary
  list(studentId: string): ReflectionView[]
  save(studentId: string, body: unknown): SavedReflection
}

/**
 * One student's week, read in a single pass, and one reflection per week.
 * A repeated save updates the same week. `keepNewer` leaves an existing row
 * in place when it is already as new as the copy being imported.
 */
export function createReflectionService(
  repository: ReflectionRepository,
  now: () => Date = () => new Date(),
): ReflectionService {
  return {
    list(studentId) {
      return repository.list(studentId).map(toReflectionView)
    },

    aggregate(studentId, weekStart, timeZone) {
      const parsed = parseWeekQuery(weekStart, timeZone, now().getTime())
      if (!parsed.ok) throw new ReflectionError(400, 'invalid_body', parsed.message)
      const week = parsed.value.window
      const startIso = new Date(week.startMs - PAD_MS).toISOString()
      const endIso = new Date(week.endMs + PAD_MS).toISOString()
      const reflection = repository.find(studentId, week.weekStart)
      return buildWeekSummary(
        week,
        {
          focus: repository.focusBetween(studentId, startIso, endIso),
          brain: repository.brainDump(studentId),
          checkIns: repository.checkInsBetween(studentId, startIso, endIso),
          notes: repository.notesBetween(studentId, startIso, endIso),
        },
        reflection ? toReflectionView(reflection) : null,
      )
    },

    save(studentId, body) {
      const parsed = parseReflectionBody(body, now().getTime())
      if (!parsed.ok) throw new ReflectionError(400, 'invalid_body', parsed.message)
      const input = parsed.value
      const timestamp = now().toISOString()
      try {
        return repository.transaction(() => {
          const existing = repository.find(studentId, input.weekStart)
          if (existing && input.keepNewer && input.updatedAt && existing.updatedAt >= input.updatedAt) {
            return { created: false, kept: true, view: toReflectionView(existing) }
          }
          const row: ReflectionRow = {
            studentId,
            weekStart: input.weekStart,
            wentWell: input.wentWell,
            wasHard: input.wasHard,
            tryNext: input.tryNext,
            focusTaskIds: input.focusTaskIds,
            createdAt: existing?.createdAt ?? timestamp,
            updatedAt: timestamp,
          }
          if (existing) {
            if (!repository.update(row)) throw new ReflectionError(409, 'conflict', CONFLICT)
            return { created: false, kept: false, view: toReflectionView(row) }
          }
          try {
            repository.insert(row)
          } catch (error) {
            if (!(error instanceof UniqueConstraintError)) throw error
            const winner = repository.find(studentId, input.weekStart)
            if (!winner) throw new ReflectionError(409, 'conflict', CONFLICT)
            if (input.keepNewer && input.updatedAt && winner.updatedAt >= input.updatedAt) {
              return { created: false, kept: true, view: toReflectionView(winner) }
            }
            const next: ReflectionRow = { ...row, createdAt: winner.createdAt }
            if (!repository.update(next)) throw new ReflectionError(409, 'conflict', CONFLICT)
            return { created: false, kept: false, view: toReflectionView(next) }
          }
          return { created: true, kept: false, view: toReflectionView(row) }
        })
      } catch (error) {
        if (error instanceof ReflectionError) throw error
        if (error instanceof UniqueConstraintError) throw new ReflectionError(409, 'conflict', CONFLICT)
        if (error instanceof Error && error.message === BODY_INVALID) {
          throw new ReflectionError(400, 'invalid_body', BODY_INVALID)
        }
        throw error
      }
    },
  }
}
