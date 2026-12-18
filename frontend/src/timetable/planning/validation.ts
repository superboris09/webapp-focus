import { isModuleId, isRecord, isTimestamp } from '../../modules/module.validation.ts'
import { isCalendarDate } from '../learning-blocks/calendar.ts'
import type { Absence, CommitmentException, DayOverride, FixedCommitment, IsoWeekday, LearningDay, ModuleLearningDemand, PlanningSettings, TimeWindow, WeeklyProfile } from './types.ts'

export class PlanningValidationError extends Error {
  readonly fields: Record<string, string>
  constructor(path: string, message: string) {
    super(message)
    this.name = 'PlanningValidationError'
    this.fields = { [path]: message }
  }
}

function fail(path: string, message: string): never { throw new PlanningValidationError(path, message) }
function record(value: unknown, path: string): Record<string, unknown> {
  return isRecord(value) ? value : fail(path, 'Bitte gültige Planungsangaben angeben.')
}
function array(value: unknown, path: string): unknown[] {
  return Array.isArray(value) ? value : fail(path, 'Bitte eine Liste angeben.')
}
function integer(value: unknown, path: string, min: number, max = Number.MAX_SAFE_INTEGER): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max
    ? value : fail(path, `Bitte eine ganze Zahl zwischen ${min} und ${max} angeben.`)
}
function date(value: unknown, path: string): string {
  return isCalendarDate(value) ? value : fail(path, 'Bitte ein gültiges Datum im Format JJJJ-MM-TT angeben.')
}
function id(value: unknown, path: string): string {
  return isModuleId(value) ? value : fail(path, 'Bitte eine gültige UUID angeben.')
}
function title(value: unknown, path: string): string {
  return typeof value === 'string' && value.trim().length > 0 && value.trim().length <= 120
    ? value.trim() : fail(path, 'Der Titel muss 1 bis 120 Zeichen enthalten.')
}
function optional<T>(value: unknown, parse: (value: unknown) => T): T | null {
  return value === undefined || value === null ? null : parse(value)
}
function unique<T>(values: T[], key: (value: T) => unknown, path: string): T[] {
  if (new Set(values.map(key)).size !== values.length) fail(path, 'Doppelte Einträge sind nicht erlaubt.')
  return values
}
function weekdays(value: unknown, path: string): IsoWeekday[] {
  const result = array(value, path).map((day, i) => integer(day, `${path}.${i}`, 1, 7) as IsoWeekday)
  if (!result.length) fail(path, 'Mindestens einen Wochentag auswählen.')
  return unique(result, day => day, path).sort((a, b) => a - b)
}
function time(value: unknown, path: string): string {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
    ? value : fail(path, 'Bitte eine Uhrzeit zwischen 00:00 und 23:59 angeben.')
}
export function normalizeTimeWindow(value: unknown, path = 'window'): TimeWindow {
  const input = record(value, path)
  const startTime = time(input.startTime, `${path}.startTime`)
  const endTime = time(input.endTime, `${path}.endTime`)
  if (endTime <= startTime) fail(`${path}.endTime`, 'Die Endzeit muss am selben Tag nach der Startzeit liegen.')
  return { startTime, endTime }
}
function windows(value: unknown, path: string): TimeWindow[] {
  const result = array(value, path).map((entry, i) => normalizeTimeWindow(entry, `${path}.${i}`))
    .sort((a, b) => a.startTime.localeCompare(b.startTime))
  for (let i = 1; i < result.length; i++) {
    if (result[i].startTime < result[i - 1].endTime) fail(path, 'Zeitfenster derselben Liste dürfen sich nicht überschneiden.')
  }
  return result
}
function availability(input: Record<string, unknown>, path: string) {
  const allowedWindows = windows(input.allowedWindows, `${path}.allowedWindows`)
  const preferredWindows = windows(input.preferredWindows, `${path}.preferredWindows`)
  for (const preferred of preferredWindows) {
    // Adjacent allowed intervals form continuous availability.
    let coveredUntil = preferred.startTime
    for (const allowed of allowedWindows) {
      if (allowed.startTime > coveredUntil) break
      if (allowed.endTime > coveredUntil) coveredUntil = allowed.endTime
    }
    if (coveredUntil < preferred.endTime) fail(`${path}.preferredWindows`, 'Bevorzugte Lernzeiten müssen vollständig innerhalb erlaubter Lernzeiten liegen.')
  }
  const maxSelfStudyMinutes = integer(input.maxSelfStudyMinutes, `${path}.maxSelfStudyMinutes`, 0, 1440)
  if (!allowedWindows.length && maxSelfStudyMinutes !== 0) fail(`${path}.maxSelfStudyMinutes`, 'Ohne erlaubte Lernzeiten muss das Tageslimit null Minuten betragen.')
  return { allowedWindows, preferredWindows, maxSelfStudyMinutes }
}

export function normalizeWeeklyProfile(value: unknown): WeeklyProfile {
  const input = record(value, 'profile')
  if (typeof input.timeZone !== 'string' || !input.timeZone || /^[+-]/.test(input.timeZone)) fail('profile.timeZone', 'Bitte eine gültige IANA-Zeitzone angeben.')
  try { new Intl.DateTimeFormat('de', { timeZone: input.timeZone }).format(0) }
  catch { fail('profile.timeZone', 'Bitte eine gültige IANA-Zeitzone angeben.') }
  const days: LearningDay[] = array(input.days, 'profile.days').map((entry, i) => {
    const path = `profile.days.${i}`
    const day = record(entry, path)
    return { weekday: integer(day.weekday, `${path}.weekday`, 1, 7) as IsoWeekday, ...availability(day, path) }
  })
  if (days.length !== 7) fail('profile.days', 'Das Wochenprofil muss alle sieben Wochentage enthalten.')
  unique(days, day => day.weekday, 'profile.days')
  const minimumBlockMinutes = integer(input.minimumBlockMinutes, 'profile.minimumBlockMinutes', 1, 1439)
  const preferredBlockMinutes = integer(input.preferredBlockMinutes, 'profile.preferredBlockMinutes', minimumBlockMinutes, 1439)
  return {
    timeZone: input.timeZone, days: days.sort((a, b) => a.weekday - b.weekday),
    maxWeeklySelfStudyMinutes: integer(input.maxWeeklySelfStudyMinutes, 'profile.maxWeeklySelfStudyMinutes', 0, 10080),
    maxModulesPerDay: integer(input.maxModulesPerDay, 'profile.maxModulesPerDay', 1),
    preferredBlockMinutes, minimumBlockMinutes,
    minimumBreakMinutes: integer(input.minimumBreakMinutes, 'profile.minimumBreakMinutes', 0, 1440),
  }
}

export function normalizeFixedCommitment(value: unknown, path = 'commitment'): FixedCommitment {
  const input = record(value, path)
  const categories = ['lecture', 'lecture-exercise', 'group-exercise', 'work', 'hobby', 'other'] as const
  if (!categories.includes(input.category as typeof categories[number])) fail(`${path}.category`, 'Bitte eine gültige Verpflichtungsart auswählen.')
  const schedule = record(input.schedule, `${path}.schedule`)
  let normalizedSchedule: FixedCommitment['schedule']
  if (schedule.kind === 'once') normalizedSchedule = { kind: 'once', date: date(schedule.date, `${path}.schedule.date`) }
  else if (schedule.kind === 'weekly') {
    const validFrom = optional(schedule.validFrom, value => date(value, `${path}.schedule.validFrom`))
    const validUntil = optional(schedule.validUntil, value => date(value, `${path}.schedule.validUntil`))
    if (validFrom && validUntil && validUntil < validFrom) fail(`${path}.schedule.validUntil`, 'Das Gültigkeitsende darf nicht vor dem Beginn liegen.')
    normalizedSchedule = { kind: 'weekly', weekdays: weekdays(schedule.weekdays, `${path}.schedule.weekdays`), validFrom, validUntil }
  } else fail(`${path}.schedule.kind`, 'Nur einmalige oder wöchentliche Termine sind erlaubt.')
  return {
    id: id(input.id, `${path}.id`), title: title(input.title, `${path}.title`),
    category: input.category as FixedCommitment['category'],
    moduleId: optional(input.moduleId, value => id(value, `${path}.moduleId`)),
    ...normalizeTimeWindow(input, path), schedule: normalizedSchedule,
  }
}

export function normalizeCommitmentException(value: unknown, path = 'exception'): CommitmentException {
  const input = record(value, path)
  const base = { id: id(input.id, `${path}.id`), commitmentId: id(input.commitmentId, `${path}.commitmentId`), occurrenceDate: date(input.occurrenceDate, `${path}.occurrenceDate`) }
  if (input.kind === 'cancel') return { ...base, kind: 'cancel' }
  if (input.kind === 'replace') return { ...base, kind: 'replace', date: date(input.date, `${path}.date`), ...normalizeTimeWindow(input, path) }
  return fail(`${path}.kind`, 'Bitte Ausfall oder Ersatztermin auswählen.')
}

export function normalizeAbsence(value: unknown, path = 'absence'): Absence {
  const input = record(value, path)
  const startDate = date(input.startDate, `${path}.startDate`)
  const endDate = date(input.endDate, `${path}.endDate`)
  if (endDate < startDate) fail(`${path}.endDate`, 'Die Abwesenheit darf nicht vor ihrem Beginn enden.')
  return { id: id(input.id, `${path}.id`), title: title(input.title, `${path}.title`), startDate, endDate,
    window: optional(input.window, value => normalizeTimeWindow(value, `${path}.window`)) }
}

export function normalizeDayOverride(value: unknown, path = 'dayOverride'): DayOverride {
  const input = record(value, path)
  return { date: date(input.date, `${path}.date`), ...availability(input, path) }
}

export function normalizeModuleLearningDemand(value: unknown, path = 'moduleDemand'): ModuleLearningDemand {
  const input = record(value, path)
  const remainingMinutes = optional(input.remainingMinutes, value => integer(value, `${path}.remainingMinutes`, 0))
  const weeklyTargetMinutes = optional(input.weeklyTargetMinutes, value => integer(value, `${path}.weeklyTargetMinutes`, 0, 10080))
  const progressPercent = optional(input.progressPercent, value => {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 100) fail(`${path}.progressPercent`, 'Der Fortschritt muss zwischen 0 und 100 Prozent liegen.')
    return value
  })
  const estimateSource = optional(input.estimateSource, value => {
    if (value !== 'user' && value !== 'derived') fail(`${path}.estimateSource`, 'Bitte eine gültige Herkunft der Schätzung angeben.')
    return value
  })
  const estimateUpdatedAt = optional(input.estimateUpdatedAt, value => {
    if (!isTimestamp(value)) fail(`${path}.estimateUpdatedAt`, 'Bitte einen gültigen ISO-Zeitstempel angeben.')
    return value
  })
  if (remainingMinutes === null ? estimateSource !== null || estimateUpdatedAt !== null : estimateSource === null || estimateUpdatedAt === null) {
    fail(path, 'Ein Restaufwand benötigt Herkunft und Aktualisierungszeit; ohne Schätzung müssen beide Angaben fehlen.')
  }
  // Progress is descriptive. Never multiply remainingMinutes by (1 - progress).
  return { moduleId: id(input.moduleId, `${path}.moduleId`), remainingMinutes, weeklyTargetMinutes, progressPercent, estimateSource, estimateUpdatedAt }
}

export function normalizePlanningSettings(value: unknown): PlanningSettings {
  const input = record(value, 'settings')
  const commitments = unique(array(input.commitments, 'commitments').map((v, i) => normalizeFixedCommitment(v, `commitments.${i}`)), v => v.id, 'commitments')
  const commitmentExceptions = unique(array(input.commitmentExceptions, 'commitmentExceptions').map((v, i) => normalizeCommitmentException(v, `commitmentExceptions.${i}`)), v => v.id, 'commitmentExceptions')
  unique(commitmentExceptions, v => `${v.commitmentId}/${v.occurrenceDate}`, 'commitmentExceptions')
  for (const exception of commitmentExceptions) {
    const commitment = commitments.find(v => v.id === exception.commitmentId)
    if (!commitment || commitment.schedule.kind !== 'weekly') fail('commitmentExceptions', 'Eine Ausnahme muss zu einer vorhandenen wöchentlichen Verpflichtung gehören.')
    const schedule = commitment.schedule
    const weekday = ((new Date(`${exception.occurrenceDate}T00:00:00Z`).getUTCDay() + 6) % 7 + 1) as IsoWeekday
    if (!schedule.weekdays.includes(weekday) || (schedule.validFrom && exception.occurrenceDate < schedule.validFrom) || (schedule.validUntil && exception.occurrenceDate > schedule.validUntil)) {
      fail('commitmentExceptions', 'Am ursprünglichen Datum findet kein gültiger Serientermin statt.')
    }
  }
  return {
    profile: optional(input.profile, normalizeWeeklyProfile), commitments, commitmentExceptions,
    absences: unique(array(input.absences, 'absences').map((v, i) => normalizeAbsence(v, `absences.${i}`)), v => v.id, 'absences'),
    dayOverrides: unique(array(input.dayOverrides, 'dayOverrides').map((v, i) => normalizeDayOverride(v, `dayOverrides.${i}`)), v => v.date, 'dayOverrides'),
    moduleDemands: unique(array(input.moduleDemands, 'moduleDemands').map((v, i) => normalizeModuleLearningDemand(v, `moduleDemands.${i}`)), v => v.moduleId, 'moduleDemands'),
  }
}
