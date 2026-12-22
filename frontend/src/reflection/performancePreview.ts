import { buildGlance } from '../insights/domain/present'
import { periodGoalHours } from '../insights/domain/present'
import { creditModel, examModels } from '../insights/domain/present'
import { VERDICT_LABEL } from '../insights/domain/examRecommendation'
import { formatDuration, formatHours } from '../insights/domain/wording'
import type { InsightsSnapshot } from '../insights/domain/types'
import { t } from '../i18n/translate'

export const SAMPLE_DATA_LABEL = 'Preview with sample data, not your real study data yet'

export type PerformancePreview =
  | {
      kind: 'sample'
      label: string
      study: string
      goal: string
      earned: number
      target: number
      modules: Array<{ id: string; name: string; ects: number; statusLabel: string }>
      exam: { name: string; dateLabel: string; verdict: string; score: number } | null
      note: string
    }
  | { kind: 'unavailable'; message: string }

function unavailableMessage(): string {
  return t('reflection.sampleUnavailable')
}

/**
 * The weekly reflection page does not copy Performance figures.
 * A demo snapshot is ignored. Live numbers stay on the Performance page.
 */
export function performancePreview(snapshot: InsightsSnapshot): PerformancePreview {
  if (snapshot.isDemo !== true) return { kind: 'unavailable', message: unavailableMessage() }
  const today = snapshot.generatedAt.slice(0, 10)
  const glance = buildGlance(snapshot, today)
  const credits = creditModel(snapshot)
  const exam = examModels(snapshot, today)[0]
  return {
    kind: 'sample',
    label: t('reflection.sampleLabel'),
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
    note: t('reflection.sampleNote'),
  }
}
