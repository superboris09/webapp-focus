import type { ModuleInput, StudyModule } from './module.types.ts'

export class ModuleValidationError extends Error {
  readonly fields: Record<string, string>

  constructor(fields: Record<string, string>) {
    super('Bitte prüfe die Modulangaben.')
    this.name = 'ModuleValidationError'
    this.fields = fields
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

/** Accepts untrusted values; numeric form fields must be converted explicitly by the caller. */
export function normalizeModuleInput(value: unknown): ModuleInput {
  const input = isRecord(value) ? value : {}
  const fields: Record<string, string> = {}
  const name = typeof input.name === 'string' ? input.name.trim() : ''
  const examDate = typeof input.examDate === 'string' ? input.examDate.trim() : input.examDate
  if (!name || name.length > 120) fields.name = 'Der Modulname muss 1 bis 120 Zeichen enthalten.'
  if (examDate !== null && examDate !== '' && (typeof examDate !== 'string' || !isCalendarDate(examDate))) {
    fields.examDate = 'Bitte ein gültiges Datum im Format JJJJ-MM-TT angeben.'
  }
  if (typeof input.creditPoints !== 'number' || !Number.isFinite(input.creditPoints)
    || input.creditPoints <= 0 || input.creditPoints > 60
    || Math.round(input.creditPoints * 10) / 10 !== input.creditPoints) {
    fields.creditPoints = 'Credit Points müssen größer 0 und höchstens 60 sein, mit maximal einer Nachkommastelle.'
  }
  if (typeof input.examAttempt !== 'number' || !Number.isSafeInteger(input.examAttempt) || input.examAttempt < 1) {
    fields.examAttempt = 'Der Prüfungsversuch muss eine positive ganze Zahl sein.'
  }
  if (!['easy', 'medium', 'hard'].includes(input.difficulty as string)) {
    fields.difficulty = 'Bitte Leicht, Mittel oder Schwer auswählen.'
  }
  if (Object.keys(fields).length) throw new ModuleValidationError(fields)
  return {
    name,
    examDate: examDate === '' ? null : examDate as string | null,
    creditPoints: input.creditPoints as number,
    examAttempt: input.examAttempt as number,
    difficulty: input.difficulty as ModuleInput['difficulty'],
  }
}

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function isModuleId(value: unknown): value is string {
  return typeof value === 'string' && uuidPattern.test(value)
}

export function isTimestamp(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value))
    && new Date(value).toISOString() === value
}

export function parseStoredModule(value: unknown): StudyModule {
  if (!isRecord(value) || !isModuleId(value.id)
    || !isTimestamp(value.createdAt) || !isTimestamp(value.updatedAt)
    || value.updatedAt < value.createdAt) {
    throw new ModuleValidationError({ storage: 'Ungültige Modul-Metadaten.' })
  }
  const input = normalizeModuleInput(value)
  if (input.name !== value.name || input.examDate !== value.examDate) {
    throw new ModuleValidationError({ storage: 'Gespeicherte Modulwerte sind nicht normalisiert.' })
  }
  return { ...input, id: value.id, createdAt: value.createdAt, updatedAt: value.updatedAt }
}
