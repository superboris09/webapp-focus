/** Local calendar dates (YYYY-MM-DD) and wall-clock times (HH:mm), never UTC instants. */
export type CalendarDate = string
export type LocalTime = string
export type IsoWeekday = 1 | 2 | 3 | 4 | 5 | 6 | 7
export type TimeWindow = { startTime: LocalTime; endTime: LocalTime }

export type LearningDay = {
  weekday: IsoWeekday
  /** Hard availability. An empty list means this day is not learnable. */
  allowedWindows: TimeWindow[]
  /** Soft preferences, constrained to allowedWindows; never grant availability. */
  preferredWindows: TimeWindow[]
  maxSelfStudyMinutes: number
}

export type WeeklyProfile = {
  timeZone: string
  days: LearningDay[]
  maxWeeklySelfStudyMinutes: number
  maxModulesPerDay: number
  preferredBlockMinutes: number
  minimumBlockMinutes: number
  minimumBreakMinutes: number
}

export type CommitmentCategory = 'lecture' | 'lecture-exercise' | 'group-exercise' | 'work' | 'hobby' | 'other'
export type CommitmentSchedule =
  | { kind: 'once'; date: CalendarDate }
  | { kind: 'weekly'; weekdays: IsoWeekday[]; validFrom: CalendarDate | null; validUntil: CalendarDate | null }

export type FixedCommitment = TimeWindow & {
  id: string
  title: string
  category: CommitmentCategory
  moduleId: string | null
  schedule: CommitmentSchedule
}

/** occurrenceDate always identifies the original occurrence, including when moved. */
export type CommitmentException = {
  id: string
  commitmentId: string
  occurrenceDate: CalendarDate
} & (
  | { kind: 'cancel' }
  | ({ kind: 'replace'; date: CalendarDate } & TimeWindow)
)

/** Inclusive date range; window=null blocks each entire day. A partial window applies on every day in the range. */
export type Absence = {
  id: string
  title: string
  startDate: CalendarDate
  endDate: CalendarDate
  window: TimeWindow | null
}

/** Replaces normal day availability, but NEVER removes commitments or absences. */
export type DayOverride = {
  date: CalendarDate
  allowedWindows: TimeWindow[]
  preferredWindows: TimeWindow[]
  maxSelfStudyMinutes: number
}

export type ModuleLearningDemand = {
  moduleId: string
  remainingMinutes: number | null
  weeklyTargetMinutes: number | null
  progressPercent: number | null
  /** Metadata describes remainingMinutes, not the weekly target. */
  estimateSource: 'user' | 'derived' | null
  estimateUpdatedAt: string | null
}

export type PlanningSettings = {
  profile: WeeklyProfile | null
  commitments: FixedCommitment[]
  commitmentExceptions: CommitmentException[]
  absences: Absence[]
  dayOverrides: DayOverride[]
  moduleDemands: ModuleLearningDemand[]
}

export type PlanningDocument = {
  revision: number
  updatedAt: string | null
  settings: PlanningSettings
}

export function emptyPlanningSettings(): PlanningSettings {
  return { profile: null, commitments: [], commitmentExceptions: [], absences: [], dayOverrides: [], moduleDemands: [] }
}

export type DeepReadonly<T> = T extends object ? { readonly [K in keyof T]: DeepReadonly<T[K]> } : T
