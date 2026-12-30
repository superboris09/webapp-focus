export type ModuleDifficulty = 'easy' | 'medium' | 'hard'

export type StudyModule = {
  id: string
  name: string
  examDate: string | null
  creditPoints: number
  examAttempt: number
  difficulty: ModuleDifficulty
  createdAt: string
  updatedAt: string
}

export type ModuleInput = {
  name: string
  examDate: string | null
  creditPoints: number
  examAttempt: number
  difficulty: ModuleDifficulty
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function isModuleId(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value)
}

export function isTimestamp(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value
}

function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function parseModuleInput(value: unknown): ModuleInput | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null
  const input = value as Record<string, unknown>
  const name = typeof input.name === 'string' ? input.name.trim() : ''
  const examRaw = typeof input.examDate === 'string' ? input.examDate.trim() : input.examDate
  if (!name || name.length > 120) return null
  if (examRaw !== null && examRaw !== '' && (typeof examRaw !== 'string' || !isCalendarDate(examRaw))) return null
  if (
    typeof input.creditPoints !== 'number' ||
    !Number.isFinite(input.creditPoints) ||
    input.creditPoints <= 0 ||
    input.creditPoints > 60 ||
    Math.round(input.creditPoints * 10) / 10 !== input.creditPoints
  ) {
    return null
  }
  if (typeof input.examAttempt !== 'number' || !Number.isSafeInteger(input.examAttempt) || input.examAttempt < 1) return null
  if (input.difficulty !== 'easy' && input.difficulty !== 'medium' && input.difficulty !== 'hard') return null
  return {
    name,
    examDate: examRaw === '' || examRaw === null || examRaw === undefined ? null : examRaw,
    creditPoints: input.creditPoints,
    examAttempt: input.examAttempt,
    difficulty: input.difficulty,
  }
}

export function parseStoredModule(value: unknown): StudyModule | null {
  const input = parseModuleInput(value)
  if (!input || value === null || typeof value !== 'object' || Array.isArray(value)) return null
  const row = value as Record<string, unknown>
  if (!isModuleId(row.id) || !isTimestamp(row.createdAt) || !isTimestamp(row.updatedAt) || row.updatedAt < row.createdAt) {
    return null
  }
  if (input.name !== row.name || input.examDate !== row.examDate) return null
  return { ...input, id: row.id, createdAt: row.createdAt, updatedAt: row.updatedAt }
}
