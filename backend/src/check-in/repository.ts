import type { Energy, Mood } from './domain.js'

export type CheckInRow = {
  id: string
  studentId: string
  energy: Energy
  mood: Mood | null
  note: string | null
  createdAt: string
  updatedAt: string
  moduleId?: string | null
  taskId?: string | null
}

/**
 * Persistence port for check-ins.
 * SQL stays in the SQLite adapter. Every read and write is scoped by the caller
 * except `findAny`, which only exists so a client-supplied id cannot collide.
 */
export interface CheckInRepository {
  insert(row: CheckInRow): void
  /** Write the row only when its stored edit time is still no later than `previousUpdatedAt`. */
  update(row: CheckInRow, previousUpdatedAt: string): boolean
  find(studentId: string, id: string): CheckInRow | null
  findAny(id: string): CheckInRow | null
  list(studentId: string): CheckInRow[]
}
