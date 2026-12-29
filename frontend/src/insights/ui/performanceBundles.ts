import { t as translate } from '../../i18n/translate'
import {
  chapterSlices,
  focusShare,
  periodGoalHours,
  periodRange,
  quizSeries,
  studyPoints,
  type SeriesPoint,
} from '../domain/present'
import type { InsightsSnapshot } from '../domain/types'
import { previousCompareLabel, type Period } from '../domain/wording'
import type { ChartKind, ChartPoint, ChartSlice, ChartTopic, CompareMode, StackPoint } from './InsightChart'
import { TONES } from './palette'

export const PERIODS: Period[] = ['day', 'week', 'term']
export const COMPARES: CompareMode[] = ['none', 'goal', 'previous']

export interface MetricBundle {
  points: ChartPoint[]
  slices: ChartSlice[]
  topics?: ChartTopic[]
  labels?: string[]
  stacks?: StackPoint[]
  sentence?: string
  value?: string
  /** Unit beside the key number. Empty when `value` already includes it. */
  headlineUnit?: string
  unit: string
  actualLabel: string
  goalLabel: string
  previousLabel: string
}

export function headlineUnit(bundle: MetricBundle, fallback?: string): string | undefined {
  return bundle.headlineUnit !== undefined ? bundle.headlineUnit : fallback
}

export function toPoints(points: SeriesPoint[]): ChartPoint[] {
  return points.map((point) => ({
    label: point.label,
    actual: point.actual,
    goal: point.goal,
    previous: point.previous,
    inProgress: point.inProgress,
  }))
}

export function sumHours(snapshot: InsightsSnapshot, start: string, end: string): number {
  return (
    snapshot.dailyStudy
      .filter((row) => row.date >= start && row.date <= end)
      .reduce((sum, row) => sum + row.focusMinutes, 0) / 60
  )
}

export function studyBundle(
  snapshot: InsightsSnapshot,
  today: string,
  period: Period,
  compare: CompareMode,
): MetricBundle {
  const range = periodRange(snapshot, today, period)
  const previousLabel = previousCompareLabel(period)
  let slices = focusShare(snapshot, today, period)

  if (compare === 'goal') {
    const actual = sumHours(snapshot, range.start, range.end)
    slices = [
      { label: translate('performance.actual'), value: actual },
      { label: translate('performance.goal'), value: periodGoalHours(snapshot, today, period) },
    ]
  } else if (compare === 'previous' && range.previousStart && range.previousEnd) {
    slices = [
      { label: translate('performance.thisPeriod'), value: sumHours(snapshot, range.start, range.end) },
      { label: previousLabel, value: sumHours(snapshot, range.previousStart, range.previousEnd) },
    ]
  }

  return {
    points: toPoints(studyPoints(snapshot, today, period)),
    slices,
    unit: 'h',
    actualLabel: translate('performance.actual'),
    goalLabel: translate('performance.goal'),
    previousLabel,
  }
}

export function chapterBundle(snapshot: InsightsSnapshot, t: (key: string) => string): MetricBundle {
  const slices = chapterSlices(snapshot)
  return {
    points: slices.map((slice) => ({ label: slice.label, actual: slice.value, goal: null, previous: null })),
    slices,
    unit: '',
    actualLabel: t('performance.chapters'),
    goalLabel: t('performance.goal'),
    previousLabel: t('performance.earlier'),
  }
}

export function quizHeadline(snapshot: InsightsSnapshot): string {
  let answered = 0
  let correct = 0
  for (const row of snapshot.dailyQuiz) {
    answered += row.questionsAnswered
    correct += row.questionsCorrect
  }
  if (answered === 0) return '0'
  return String(Math.round((correct / answered) * 100))
}

export function quizBundle(
  snapshot: InsightsSnapshot,
  today: string,
  period: Period,
  t: (key: string) => string,
): MetricBundle {
  const series = quizSeries(snapshot, today, period)
  return {
    points: [],
    slices: [],
    labels: series[0]?.points.map((point) => point.label) ?? [],
    topics: series.map((topic, index) => ({
      name: topic.name,
      tone: TONES[index % TONES.length],
      values: topic.points.map((point) => point.value),
      previous: topic.points.map((point) => point.previous),
    })),
    unit: '%',
    actualLabel: t('performance.accuracy'),
    goalLabel: t('performance.goal'),
    previousLabel: previousCompareLabel(period),
  }
}

export function checkInSentence(
  t: (key: string, params?: Record<string, string | number>) => string,
  sentence: string,
  count: number,
  linked = 0,
): string {
  const base =
    count <= 0
      ? `${sentence} ${t('performance.checkInsZero')}`
      : `${sentence} ${t('performance.checkIns', { count })}`
  if (linked <= 0) return base
  if (linked === 1) return `${base} ${t('performance.linkedOne')}`
  return `${base} ${t('performance.linkedMany', { count: linked })}`
}

export function chartLabel(kind: ChartKind, t: (key: string) => string): string {
  if (kind === 'donut') return t('performance.donut')
  if (kind === 'bar') return t('performance.bar')
  return t('performance.line')
}

export function periodLabel(period: Period, t: (key: string) => string): string {
  if (period === 'day') return t('performance.day')
  if (period === 'week') return t('performance.week')
  return t('performance.term')
}
