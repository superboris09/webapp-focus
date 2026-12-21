/** Calendar day in the user's local timezone, `YYYY-MM-DD`. */
export type ISODate = string

export type Priority = 'high' | 'med' | 'low'
export type ModuleStatus = 'done' | 'in_progress' | 'planned'
export type ChapterStatus = 'done' | 'in_progress' | 'not_started'

export interface Term {
  id: string
  name: string
  start: ISODate
  end: ISODate
  creditsTarget: number
}

/** A university module, not a code module. */
export interface StudyModule {
  id: string
  name: string
  /** Must be greater than 0. */
  ects: number
  priority: Priority
  status: ModuleStatus
  /** Absent when the module has no exam this term, and is then not scored. */
  exam?: { date: ISODate }
}

export interface Chapter {
  id: string
  moduleId: string
  title: string
  order: number
  status: ChapterStatus
}

/** One row per date and module. Counts only — percentages are derived. */
export interface DailyStudyRollup {
  date: ISODate
  /** Null when the session was not tagged to a module. */
  moduleId: string | null
  /** Minutes actually focused, in sessions that finished and sessions that ended early. */
  focusMinutes: number
  /** Sessions that ran to the end. */
  sessionsCompleted: number
  /**
   * Sessions that ended early. Does not feed the exam score.
   * Total sessions = sessionsCompleted + sessionsLeftEarly.
   */
  sessionsLeftEarly: number
  /** Where the minutes came from. Demo rows omit this and stay tagged by module. */
  source?: 'pomodoro' | 'notes' | 'timetable'
}

export interface DailyQuizRollup {
  date: ISODate
  moduleId: string
  questionsAnswered: number
  questionsCorrect: number
}

export interface WeeklyGoal {
  weekStart: ISODate
  focusMinutesGoal: number
}

/** Demo-only. Never feeds exam scoring. */
export interface HealthDay {
  date: ISODate
  sleepMinutes?: number
  steps?: number
  calories?: number
  waterMl?: number
  mood?: 'low' | 'okay' | 'good'
}

export interface InsightsSnapshot {
  schemaVersion: 1
  /** Drives the sample-data banner. */
  isDemo: boolean
  generatedAt: string
  term: Term
  modules: StudyModule[]
  chapters: Chapter[]
  dailyStudy: DailyStudyRollup[]
  dailyQuiz: DailyQuizRollup[]
  goals: WeeklyGoal[]
  /** Absent until a health integration exists. */
  health?: HealthDay[]
  /** Signed-in check-ins, bucketed to a local calendar day. */
  checkIns?: Array<{ date: ISODate; energy: string; moduleId?: string | null; taskId?: string | null }>
}

/** Built by `toExamInput`. Never stored. */
export interface ExamInput {
  moduleId: string
  ects: number
  priority: Priority
  examDate: ISODate
  termStart: ISODate
  today: ISODate
  /** Sum of focus minutes / 60 for this module, from term start through today. */
  hoursStudied: number
  /** Same sum over the last pace window, including today. */
  hoursLastWindow: number
  /** `(done + 0.5 * in progress) / chapters`, or 0 when the module has no chapters. */
  coverage: number
  /** Correct / answered over the term, or null below the quiz minimum. */
  quizAccuracy: number | null
}

export type Verdict = 'likely' | 'possible' | 'postpone'

export type ReasonCode =
  | 'EXAM_PASSED'
  | 'INFEASIBLE_DAILY_LOAD'
  | 'ON_TRACK'
  | 'BEHIND_PACE'
  | 'PACE_BELOW_TARGET'
  | 'STRONG_COVERAGE'
  | 'LOW_COVERAGE'
  | 'STRONG_ACCURACY'
  | 'LOW_ACCURACY'
  | 'NO_QUIZ_DATA'
  | 'HIGH_PRIORITY'
  | 'LOW_PRIORITY'
  | 'HEAVY_MODULE'

export interface Reason {
  code: ReasonCode
  message: string
  values?: Record<string, number>
}

export interface ExamRecommendation {
  /** Integer 0..100. Shown as the chance of being ready (estimate). */
  score: number
  verdict: Verdict
  reasons: Reason[]
  requiredHours: number
  projectedHours: number
  paceRatio: number
  hoursPerDayNeeded: number
  /** `hoursPerDayNeeded * 7`. Infinity on exam day when hours remain. */
  hoursPerWeekNeeded: number
  daysLeft: number
}

export interface HourPoint {
  date: ISODate
  hours: number
}

export interface HourProjection {
  actual: HourPoint[]
  projected: HourPoint[]
  bandLow: HourPoint[]
  bandHigh: HourPoint[]
  required: HourPoint[]
  examDate: ISODate
}

export interface NextAction {
  moduleId: string | null
  chapterId: string | null
  minutes: 15
  message: string
}
