import type { DeepReadonly } from '../types'
import type { PlanningRules } from './types'
import { t } from '../../../i18n/translate'

export const DEFAULT_PLANNING_RULES: DeepReadonly<PlanningRules> = Object.freeze({
  version: '2A.2-v1', weights: Object.freeze({ exam: 40, pressure: 30, difficulty: 15, attempt: 10, credits: 5 }),
  nearExamDays: 28, attemptReference: 3, creditReference: 10,
})

export function resolveRules(input: DeepReadonly<PlanningRules> = DEFAULT_PLANNING_RULES): PlanningRules {
  if (!input.version.trim()) throw new Error(t('timetable.engine.rulesVersion'))
  for (const key of ['exam', 'pressure', 'difficulty', 'attempt', 'credits'] as const) {
    const value = input.weights[key]
    if (!Number.isFinite(value) || value < 0 || value > 1000) throw new Error(t('timetable.engine.invalidWeight'))
  }
  if (Object.values(input.weights).reduce((sum, value) => sum + value, 0) <= 0) throw new Error(t('timetable.engine.positiveWeight'))
  for (const value of [input.nearExamDays, input.attemptReference, input.creditReference]) {
    if (!Number.isFinite(value) || value <= 0) throw new Error(t('timetable.engine.invalidConfig'))
  }
  const result = { ...input, weights: { ...input.weights } }
  if (result.version === DEFAULT_PLANNING_RULES.version && (Object.keys(result.weights).some(key => result.weights[key as keyof typeof result.weights] !== DEFAULT_PLANNING_RULES.weights[key as keyof typeof result.weights])
    || result.nearExamDays !== DEFAULT_PLANNING_RULES.nearExamDays || result.attemptReference !== DEFAULT_PLANNING_RULES.attemptReference || result.creditReference !== DEFAULT_PLANNING_RULES.creditReference)) {
    throw new Error(t('timetable.engine.customVersion'))
  }
  return result
}
