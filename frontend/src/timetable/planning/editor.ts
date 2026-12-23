import { t } from '../../i18n/translate'
import { formatIsoDate } from '../../i18n/format'
import type { DeepReadonly, PlanningDocument, PlanningSettings, TimeWindow, WeeklyProfile } from './types'
import type { PlanningStore } from './store'
import { normalizeDayOverride, normalizePlanningSettings, PlanningValidationError } from './validation'
import { addDays } from '../learning-blocks/calendar'
import { weekdayNames as translatedWeekdays } from '../labels'

export type PlanningArea = 'availability' | 'commitments' | 'demands'
export const weekdayNames = new Proxy([] as string[], { get: (_target, key) => typeof key === 'string' && /^\d+$/.test(key) ? translatedWeekdays()[Number(key)] : translatedWeekdays()[key as never] })
export type Preference = 'flexible' | 'morning' | 'afternoon' | 'evening' | 'custom'
const preferenceWindows: Record<Exclude<Preference, 'custom' | 'flexible'>, TimeWindow> = {
  morning: { startTime: '06:00', endTime: '12:00' },
  afternoon: { startTime: '12:00', endTime: '18:00' },
  evening: { startTime: '18:00', endTime: '23:59' },
}

/** Converts a UI choice into the existing preference windows; never expands allowed time. */
export function preferredWindowsFor(allowed: readonly TimeWindow[], preference: Exclude<Preference, 'custom'>): TimeWindow[] {
  if (preference === 'flexible') return []
  const target = preferenceWindows[preference]
  return allowed.flatMap(window => {
    const startTime = window.startTime > target.startTime ? window.startTime : target.startTime
    const endTime = window.endTime < target.endTime ? window.endTime : target.endTime
    return startTime < endTime ? [{ startTime, endTime }] : []
  })
}

export function preferenceOf(allowed: readonly TimeWindow[], preferred: readonly TimeWindow[]): Preference {
  if (!preferred.length) return 'flexible'
  for (const preference of ['morning', 'afternoon', 'evening'] as const) {
    if (JSON.stringify(preferredWindowsFor(allowed, preference)) === JSON.stringify(preferred)) return preference
  }
  return 'custom'
}

export function suggestedProfile(timeZone: string): WeeklyProfile {
  return {
    timeZone, days: [0, 1, 2, 3, 4, 5, 6].map((_, i) => ({ weekday: (i + 1) as 1 | 2 | 3 | 4 | 5 | 6 | 7,
      allowedWindows: i < 5 ? [{ startTime: '09:00', endTime: '18:00' }] : [], preferredWindows: [], maxSelfStudyMinutes: i < 5 ? 120 : 0 })),
    maxWeeklySelfStudyMinutes: 600, maxModulesPerDay: 2,
    preferredBlockMinutes: 50, minimumBlockMinutes: 25, minimumBreakMinutes: 10,
  }
}

/** Blank required fields stay invalid; blank optional fields remain unknown, never zero. */
export function inputNumber(value: string): number { return value.trim() === '' ? NaN : Number(value) }
export function hoursToMinutes(value: string): number {
  // Remove binary floating-point noise, without rounding arbitrary fractions into valid minutes.
  return Math.round(inputNumber(value) * 60 * 1e8) / 1e8
}
export function optionalHours(value: string): number | null { return value.trim() === '' ? null : hoursToMinutes(value) }
export function optionalNumber(value: string): number | null { return value.trim() === '' ? null : Number(value) }

export function setRemainingEstimate(settings: PlanningSettings, index: number, minutes: number | null, now = new Date().toISOString()) {
  const demand = settings.moduleDemands[index]
  if (Object.is(demand.remainingMinutes, minutes)) return
  demand.remainingMinutes = minutes
  demand.estimateSource = minutes === null ? null : 'user'
  demand.estimateUpdatedAt = minutes === null ? null : now
}

/** UI convenience: materializes existing DayOverride records, never a second recurrence model. */
export function copyOverrideThrough(settings: PlanningSettings, index: number, endDate: string): PlanningSettings {
  const source = normalizeDayOverride(settings.dayOverrides[index])
  normalizeDayOverride({ ...source, date: endDate })
  if (endDate < source.date) throw new PlanningValidationError('overrideRange', t('timetable.planning.endBeforeStart'))
  const result = structuredClone(settings)
  let date = source.date
  let count = 0
  while (date < endDate) {
    if (++count > 365) throw new PlanningValidationError('overrideRange', t('timetable.planning.maxYear'))
    date = addDays(date, 1)
    if (result.dayOverrides.some(day => day.date === date)) throw new PlanningValidationError('overrideRange', t('timetable.planning.overrideExists', { date: formatIsoDate(date) }))
    result.dayOverrides.push({ ...structuredClone(source), date })
  }
  return normalizePlanningSettings(result)
}

export type EditorSnapshot = {
  area: PlanningArea
  draft: PlanningSettings
  revision: number
  dirty: boolean
  saving: boolean
  fields: Record<string, string>
  error: string
  saved: boolean
}

/** UI editing session only; all validation and persistence remain in the existing planning store. */
export class PlanningEditorSession {
  private snapshot: EditorSnapshot
  private initial: string
  private readonly listeners = new Set<() => void>()
  private readonly timeZone: string

  constructor(document: DeepReadonly<PlanningDocument>, timeZone: string, area: PlanningArea = 'availability') {
    this.timeZone = timeZone
    this.snapshot = this.createSnapshot(document, area)
    this.initial = JSON.stringify(this.snapshot.draft)
  }
  private createSnapshot(document: DeepReadonly<PlanningDocument>, area: PlanningArea): EditorSnapshot {
    // structuredClone detaches the deeply frozen store snapshot.
    const draft = structuredClone(document.settings) as PlanningSettings
    if (area === 'availability' && draft.profile === null) draft.profile = suggestedProfile(this.timeZone)
    return { area, draft, revision: document.revision, dirty: false, saving: false, fields: {}, error: '', saved: false }
  }
  getSnapshot = (): EditorSnapshot => this.snapshot
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener) } }
  private publish(patch: Partial<EditorSnapshot>) {
    this.snapshot = { ...this.snapshot, ...patch }
    this.listeners.forEach(listener => listener())
  }
  change = (update: (draft: PlanningSettings) => void) => {
    if (this.snapshot.saving) return
    const draft = structuredClone(this.snapshot.draft)
    update(draft)
    this.publish({ draft, dirty: JSON.stringify(draft) !== this.initial, fields: {}, error: '', saved: false })
  }
  reset = (document: DeepReadonly<PlanningDocument>, area = this.snapshot.area, confirmDiscard: () => boolean = () => true): boolean => {
    if (this.snapshot.saving || (this.snapshot.dirty && !confirmDiscard())) return false
    this.snapshot = this.createSnapshot(document, area)
    this.initial = JSON.stringify(this.snapshot.draft)
    this.publish({})
    return true
  }
  save = async (store: PlanningStore): Promise<boolean> => {
    if (this.snapshot.saving) return false
    this.publish({ saving: true, fields: {}, error: '', saved: false })
    try {
      const document = await store.save(this.snapshot.draft, this.snapshot.revision)
      this.snapshot = this.createSnapshot(document, this.snapshot.area)
      this.initial = JSON.stringify(this.snapshot.draft)
      this.publish({ saved: true })
      return true
    } catch (cause) {
      this.publish({ saving: false, fields: cause instanceof PlanningValidationError ? cause.fields : {},
        error: cause instanceof Error ? cause.message : t('timetable.planning.saveFailed') })
      return false
    }
  }
}
