/**
 * The only place exam thresholds live.
 * `InsightsConfig` widens the numeric literals so a test can override one field.
 * The values themselves still live only in `INSIGHTS_CONFIG`.
 */
export const INSIGHTS_CONFIG = {
  HOURS_PER_ECTS: 27.5,
  /** Boris, 16 Nov: count 100% of the ECTS workload as tracked hours. 5 ECTS = 137.5 h. */
  SELF_STUDY_SHARE: 1.0,
  PACE_WINDOW_DAYS: 14,
  BAND_SHORT_DAYS: 7,
  BAND_LONG_DAYS: 28,
  MAX_HOURS_PER_DAY: 6,
  WEIGHTS: { pace: 0.45, coverage: 0.25, accuracy: 0.2, priority: 0.1 },
  PRIORITY_SCORE: { high: 100, med: 60, low: 30 },
  LIKELY_MIN_SCORE: 70,
  POSSIBLE_MIN_SCORE: 45,
  LIKELY_MIN_PACE_RATIO: 0.9,
  QUIZ_MIN_QUESTIONS: 10,
  COVERAGE_LOW: 0.5,
  COVERAGE_STRONG: 0.8,
  ACCURACY_LOW: 0.6,
  ACCURACY_STRONG: 0.8,
  HEAVY_MODULE_ECTS: 10,
  MAX_REASONS: 4,
} as const

export type InsightsConfig = {
  [K in keyof typeof INSIGHTS_CONFIG]: K extends 'WEIGHTS'
    ? { pace: number; coverage: number; accuracy: number; priority: number }
    : K extends 'PRIORITY_SCORE'
      ? { high: number; med: number; low: number }
      : number
}

export const EXPLANATION =
  "This is an estimate, not a grade. We compare the study hours this module usually needs (based on its credits) with where your current pace will get you by exam day, using your last 2 weeks. We also look at how many chapters you've covered, your quiz results if you have at least 10 answers, and how important you said this exam is. If the plan would need more than 6 hours a day, we suggest thinking about postponing. Postponing is a valid plan."
