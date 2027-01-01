import type { BrainBucket, CheckInFact, Energy, FocusFact, Mood, NoteFact } from './domain.js'
import type { ReflectionView } from './domain.js'

export type ReflectionRow = {
  studentId: string
  weekStart: string
  wentWell: string | null
  wasHard: string | null
  tryNext: string | null
  focusTaskIds: string[]
  createdAt: string
  updatedAt: string
}

/**
 * Reads one student's week, and stores that student's reflection.
 * Every method takes the caller's student id. Another student's rows are absent.
 */
export interface ReflectionRepository {
  transaction<T>(fn: () => T): T
  find(studentId: string, weekStart: string): ReflectionRow | null
  list(studentId: string): ReflectionRow[]
  insert(row: ReflectionRow): void
  update(row: ReflectionRow): boolean
  focusBetween(studentId: string, startIso: string, endIso: string): FocusFact[]
  brainDump(studentId: string): Array<{
    id: string
    text: string
    bucket: BrainBucket
    done: boolean
    createdAt: string
    updatedAt: string
  }>
  checkInsBetween(studentId: string, startIso: string, endIso: string): CheckInFact[]
  notesBetween(studentId: string, startIso: string, endIso: string): NoteFact[]
}

export function toReflectionView(row: ReflectionRow): ReflectionView {
  return {
    weekStart: row.weekStart,
    wentWell: row.wentWell,
    wasHard: row.wasHard,
    tryNext: row.tryNext,
    focusTaskIds: [...row.focusTaskIds],
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export type { Energy, Mood }
