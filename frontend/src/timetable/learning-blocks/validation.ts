import { isModuleId, isRecord, isTimestamp } from '../../modules/module.validation.ts'
import { displayDate, isCalendarDate, weekDays } from './calendar.ts'
import type { LearningBlock, LearningBlockInput } from './types.ts'
import { t } from '../../i18n/translate'

export class LearningBlockValidationError extends Error {
  readonly fields: Record<string, string>
  constructor(fields: Record<string, string>) {
    super(t('timetable.blocks.checkDetails'))
    this.name = 'LearningBlockValidationError'
    this.fields = fields
  }
}

export class LearningBlockConflictError extends LearningBlockValidationError {
  readonly conflict: Pick<LearningBlock, 'id' | 'date' | 'startTime' | 'endTime'>
  constructor(block: LearningBlock) {
    const message = t('timetable.blocks.overlap', { date: displayDate(block.date), start: block.startTime, end: block.endTime })
    super({ startTime: message })
    this.name = 'LearningBlockConflictError'
    this.message = message
    this.conflict = { id: block.id, date: block.date, startTime: block.startTime, endTime: block.endTime }
  }
}

export function normalizeBlock(value: unknown): LearningBlockInput {
  const input = isRecord(value) ? value : {}
  const errors: Record<string, string> = {}
  if (!isModuleId(input.moduleId)) errors.moduleId = t('timetable.blocks.chooseModule')
  if (!isCalendarDate(input.date)) errors.date = t('timetable.blocks.validDate')
  else {
    try { weekDays(input.date) }
    catch { errors.date = t('timetable.blocks.dateOutOfRange') }
  }
  const isTime = (time: unknown) => typeof time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(time)
  if (!isTime(input.startTime)) errors.startTime = t('timetable.blocks.startTime')
  if (!isTime(input.endTime)) errors.endTime = t('timetable.blocks.endTime')
  if (!errors.startTime && !errors.endTime && (input.endTime as string) <= (input.startTime as string)) {
    errors.endTime = t('timetable.blocks.endAfterStart')
  }
  const goal = input.goal === undefined ? '' : typeof input.goal === 'string' ? input.goal.trim() : null
  if (goal === null || goal.length > 300) errors.goal = t('timetable.blocks.goalLength')
  if (Object.keys(errors).length) throw new LearningBlockValidationError(errors)
  return { moduleId: input.moduleId as string, date: input.date as string, startTime: input.startTime as string,
    endTime: input.endTime as string, goal: goal! }
}

export function parseBlock(value: unknown, version?: 1 | 2): LearningBlock {
  if (!isRecord(value) || !isModuleId(value.id) || !isTimestamp(value.createdAt) || !isTimestamp(value.updatedAt)
    || value.updatedAt < value.createdAt) throw new Error(t('timetable.storage.invalidMetadata'))
  const input = normalizeBlock(value)
  if (input.goal !== value.goal) throw new Error(t('timetable.storage.invalidStoredGoal'))
  const base = { ...input, id: value.id, createdAt: value.createdAt, updatedAt: value.updatedAt }
  if (value.source === 'manual' || (value.source === undefined && version !== 2)) {
    if (value.planId !== undefined || value.proposalBlockId !== undefined || value.acceptedAt !== undefined) throw new Error(t('timetable.storage.invalidManual'))
    return { ...base, source: 'manual' }
  }
  if (version !== 1 && value.source === 'planner' && isPlanIdentity(value.planId) && isPlanIdentity(value.proposalBlockId)
    && isTimestamp(value.acceptedAt) && value.acceptedAt === value.createdAt) {
    return { ...base, source: 'planner', planId: value.planId, proposalBlockId: value.proposalBlockId, acceptedAt: value.acceptedAt }
  }
  throw new Error(t('timetable.storage.invalidBlockOrigin'))
}

export function isPlanIdentity(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 500 && value.trim() === value
}

export function assertNoOverlap(input: LearningBlockInput, blocks: readonly LearningBlock[], ignoreId?: string): void {
  const conflict = blocks.find(block => block.id !== ignoreId && block.date === input.date
    && input.startTime < block.endTime && block.startTime < input.endTime)
  if (conflict) throw new LearningBlockConflictError(conflict)
}
