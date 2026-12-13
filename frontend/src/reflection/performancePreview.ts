import { buildGlance } from '../insights/domain/present'
import { periodGoalHours } from '../insights/domain/present'
import { creditModel, examModels } from '../insights/domain/present'
import { VERDICT_LABEL } from '../insights/domain/examRecommendation'
import { formatDuration, formatHours } from '../insights/domain/wording'
import type { InsightsSnapshot } from '../insights/domain/types'

export const SAMPLE_DATA_LABEL = 'Preview with sample data, not your real study data yet'

export type PerformancePreview =
  | {
      kind: 'sample'
      label: typeof SAMPLE_DATA_LABEL
      study: string
      goal: string
      earned: number
      target: number
      modules: Array<{ id: string; name: string; ects: number; statusLabel: string }>
      exam: { name: string; dateLabel: string; verdict: string; score: number } | null
      note: string
    }
  | { kind: 'unavailable'; message: string }

const UNAVAILABLE = 'Performance will show your own study data when that page stops using the sample student.'

/**
 * The Performance page is still the sample student.
 * This preview repeats a few of those sample figures and never folds them
 * into the real week. A snapshot that is not marked as a demo contributes
 * no numbers at all.
 */
export function performancePreview(snapshot: InsightsSnapshot): PerformancePreview {
  if (snapshot.isDemo !== true) return { kind: 'unavailable', message: UNAVAILABLE }
  const today = snapshot.generatedAt.slice(0, 10)
  const glance = buildGlance(snapshot, today)
  const credits = creditModel(snapshot)
  const exam = examModels(snapshot, today)[0]
  return {
    kind: 'sample',
    label: SAMPLE_DATA_LABEL,
    study: formatDuration(glance.focusMinutes),
    goal: formatHours(periodGoalHours(snapshot, today, 'week')),
    earned: credits.earned,
    target: credits.target,
    modules: credits.modules.map((module) => ({
      id: module.id,
      name: module.name,
      ects: module.ects,
      statusLabel: module.statusLabel,
    })),
    exam: exam
      ? {
          name: exam.name,
          dateLabel: exam.dateLabel,
          verdict: VERDICT_LABEL[exam.recommendation.verdict],
          score: exam.recommendation.score,
        }
      : null,
    note: 'These figures are the sample student from the Performance page. They are not your study hours, and they stay the same when you change weeks.',
  }
}
