import { isModuleId, isRecord, isTimestamp } from '../../modules/module.validation.ts'
import { displayDate, isCalendarDate, weekDays } from './calendar.ts'
import type { LearningBlock, LearningBlockInput } from './types.ts'

export class LearningBlockValidationError extends Error {
  readonly fields: Record<string, string>
  constructor(fields: Record<string, string>) {
    super('Bitte prüfe die Angaben des Lernblocks.')
    this.name = 'LearningBlockValidationError'
    this.fields = fields
  }
}

export class LearningBlockConflictError extends LearningBlockValidationError {
  readonly conflict: Pick<LearningBlock, 'id' | 'date' | 'startTime' | 'endTime'>
  constructor(block: LearningBlock) {
    const message = `Überschneidung mit dem vorhandenen Lernblock am ${displayDate(block.date)} von ${block.startTime} bis ${block.endTime} Uhr. Bitte andere Zeiten wählen.`
    super({ startTime: message })
    this.name = 'LearningBlockConflictError'
    this.message = message
    this.conflict = { id: block.id, date: block.date, startTime: block.startTime, endTime: block.endTime }
  }
}

export function normalizeBlock(value: unknown): LearningBlockInput {
  const input = isRecord(value) ? value : {}
  const errors: Record<string, string> = {}
  if (!isModuleId(input.moduleId)) errors.moduleId = 'Bitte ein Modul auswählen.'
  if (!isCalendarDate(input.date)) errors.date = 'Bitte ein gültiges Datum angeben.'
  else {
    try { weekDays(input.date) }
    catch { errors.date = 'Dieses Datum liegt außerhalb des darstellbaren Kalenderbereichs.' }
  }
  const isTime = (time: unknown) => typeof time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(time)
  if (!isTime(input.startTime)) errors.startTime = 'Bitte eine Startzeit zwischen 00:00 und 23:59 angeben.'
  if (!isTime(input.endTime)) errors.endTime = 'Bitte eine Endzeit zwischen 00:00 und 23:59 angeben.'
  if (!errors.startTime && !errors.endTime && (input.endTime as string) <= (input.startTime as string)) {
    errors.endTime = 'Die Endzeit muss am selben Tag nach der Startzeit liegen.'
  }
  const goal = input.goal === undefined ? '' : typeof input.goal === 'string' ? input.goal.trim() : null
  if (goal === null || goal.length > 300) errors.goal = 'Das Lernziel darf höchstens 300 Zeichen enthalten.'
  if (Object.keys(errors).length) throw new LearningBlockValidationError(errors)
  return { moduleId: input.moduleId as string, date: input.date as string, startTime: input.startTime as string,
    endTime: input.endTime as string, goal: goal! }
}

export function parseBlock(value: unknown, version?: 1 | 2): LearningBlock {
  if (!isRecord(value) || !isModuleId(value.id) || !isTimestamp(value.createdAt) || !isTimestamp(value.updatedAt)
    || value.updatedAt < value.createdAt) throw new Error('Ungültige Lernblock-Metadaten.')
  const input = normalizeBlock(value)
  if (input.goal !== value.goal) throw new Error('Ungültiges gespeichertes Lernziel.')
  const base = { ...input, id: value.id, createdAt: value.createdAt, updatedAt: value.updatedAt }
  if (value.source === 'manual' || (value.source === undefined && version !== 2)) {
    if (value.planId !== undefined || value.proposalBlockId !== undefined || value.acceptedAt !== undefined) throw new Error('Ungültige manuelle Herkunftsmetadaten.')
    return { ...base, source: 'manual' }
  }
  if (version !== 1 && value.source === 'planner' && isPlanIdentity(value.planId) && isPlanIdentity(value.proposalBlockId)
    && isTimestamp(value.acceptedAt) && value.acceptedAt === value.createdAt) {
    return { ...base, source: 'planner', planId: value.planId, proposalBlockId: value.proposalBlockId, acceptedAt: value.acceptedAt }
  }
  throw new Error('Ungültige Lernblock-Herkunft.')
}

export function isPlanIdentity(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 500 && value.trim() === value
}

export function assertNoOverlap(input: LearningBlockInput, blocks: readonly LearningBlock[], ignoreId?: string): void {
  const conflict = blocks.find(block => block.id !== ignoreId && block.date === input.date
    && input.startTime < block.endTime && block.startTime < input.endTime)
  if (conflict) throw new LearningBlockConflictError(conflict)
}
