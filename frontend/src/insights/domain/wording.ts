import { formatNumber } from '../../i18n/format'
import { getLanguage } from '../../i18n/language'
import { t } from '../../i18n/translate'
import type { ModuleStatus, Verdict } from './types'
import { VERDICT_LABEL } from './examRecommendation'

export type Period = 'day' | 'week' | 'term'

const BANNED = /\b(behind|failed|missed|only|streak lost)\b/i

/** Visible copy stays free of failure wording. Throws in dev if a sentence drifts. */
export function assertCalm(text: string) {
  if (BANNED.test(text)) throw new Error(`Failure wording in copy: ${text}`)
  return text
}

function localeCount(value: number, digits = 0) {
  return formatNumber(value, { maximumFractionDigits: digits, minimumFractionDigits: digits })
}

function trimNumber(value: number) {
  const rounded = Math.round(value * 10) / 10
  if (getLanguage() === 'en') {
    return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)
  }
  return formatNumber(rounded, { maximumFractionDigits: 1, minimumFractionDigits: Number.isInteger(rounded) ? 0 : 1 })
}

export function formatDuration(minutes: number) {
  const whole = Math.max(0, Math.round(minutes))
  const hours = Math.floor(whole / 60)
  const mins = whole % 60
  if (hours === 0) return t('performance.durationMin', { count: mins })
  if (mins === 0) return t('performance.durationHour', { count: hours })
  return t('performance.durationHourMin', { hours, minutes: mins })
}

export function formatHours(hours: number) {
  if (!Number.isFinite(hours)) return t('performance.examDay')
  const rounded = Math.round(hours * 10) / 10
  const text =
    getLanguage() === 'en'
      ? Number.isInteger(rounded)
        ? String(rounded)
        : rounded.toFixed(1)
      : formatNumber(rounded, { maximumFractionDigits: 1, minimumFractionDigits: Number.isInteger(rounded) ? 0 : 1 })
  return `${text} ${t('performance.hourUnit')}`
}

export function formatCount(value: number) {
  return localeCount(Math.round(value))
}

export function previousCompareLabel(period: Period) {
  if (period === 'day') return t('performance.compareDay')
  if (period === 'week') return t('performance.compareWeek')
  return t('performance.compareTerm')
}

export function focusWeekSentence(thisMinutes: number, lastMinutes: number, goalMinutes: number) {
  return focusPeriodSentence(thisMinutes, lastMinutes, goalMinutes, 'week', false)
}

/** Goal percent is for a finished period. A period still running says "so far" and skips the percent. */
export function focusPeriodSentence(
  minutes: number,
  comparisonMinutes: number,
  goalMinutes: number,
  period: Period,
  inProgress: boolean,
) {
  if (minutes <= 0) {
    if (period === 'day') return t('performance.noSessionsToday')
    if (period === 'term') return t('performance.noSessionsTerm')
    return t('performance.noSessionsWeek')
  }
  const time = formatDuration(minutes)
  if (inProgress) {
    if (period === 'day') return t('performance.focusSoFarDay', { time })
    if (period === 'term') return t('performance.focusSoFarTerm', { time })
    return t('performance.focusSoFarWeek', { time })
  }
  const name = period === 'day' ? t('performance.periodToday') : period === 'term' ? t('performance.periodThisTerm') : t('performance.periodThisWeek')
  const lastName = period === 'day' ? t('performance.lastYesterday') : period === 'term' ? t('performance.lastTerm') : t('performance.lastWeekName')
  const lighter = period === 'day' ? t('performance.lighterDay') : period === 'term' ? t('performance.lighterTerm') : t('performance.lighterWeek')
  const goal = goalMinutes > 0 ? t('performance.goalPercent', { percent: Math.round((minutes / goalMinutes) * 100) }) : ''
  if (minutes < comparisonMinutes) return t('performance.focusLighter', { time, name, goal, lighter })
  if (minutes > comparisonMinutes) {
    return t('performance.focusMore', { time, name, goal, extra: formatDuration(minutes - comparisonMinutes), last: lastName })
  }
  return t('performance.focusLevel', { time, name, goal, last: lastName })
}

export function sessionsPeriodSentence(count: number, last: number, period: Period, inProgress: boolean) {
  if (inProgress) {
    if (count <= 0) {
      if (period === 'day') return t('performance.noSessionsToday')
      if (period === 'term') return t('performance.noSessionsTerm')
      return t('performance.noSessionsWeek')
    }
    const noun = t('performance.sessionNoun', { count })
    if (period === 'day') return t('performance.sessionsSoFarDay', { count, noun })
    if (period === 'term') return t('performance.sessionsSoFarTerm', { count, noun })
    return t('performance.sessionsSoFarWeek', { count, noun })
  }
  return sessionsSentence(count, last)
}

export function pomodoroSentence(finished: number, endedEarly: number) {
  const finishedText = t('performance.pomodoroFinished', { count: finished })
  const earlyText = t('performance.pomodoroEarly', { count: endedEarly })
  return t('performance.pomodoroSentence', { finished: finishedText, early: earlyText })
}

export function sessionsSentence(count: number, last: number) {
  if (count <= 0) return t('performance.noSessionsWeek')
  const noun = t('performance.sessionNoun', { count })
  if (count < last) return t('performance.sessionsLighter', { count, noun })
  if (count > last) return t('performance.sessionsMore', { count, noun })
  return t('performance.sessionsLevel', { count, noun })
}

export function chaptersSentence(done: number, inProgress: number) {
  const doneText = t('performance.chaptersDone', { count: done })
  if (inProgress <= 0) return doneText
  return t('performance.chaptersBoth', { done: doneText, progress: t('performance.chaptersProgress', { count: inProgress }) })
}

export function nextExamSentence(name: string | null, days: number | null) {
  if (!name || days === null) return t('performance.noExam')
  if (days === 0) return t('performance.examToday', { name })
  return t('performance.examInDays', { name, count: days })
}

export function creditsSentence(earned: number, target: number, modulesLeft: number) {
  const toGo = Math.max(0, target - earned)
  return t('performance.creditsSentence', {
    earned: trimNumber(earned),
    target: trimNumber(target),
    toGo: trimNumber(toGo),
    count: modulesLeft,
    noun: t('performance.moduleNoun', { count: modulesLeft }),
  })
}

export function weeklyNeedSentence(name: string, perDay: number, perWeek: number) {
  if (!Number.isFinite(perWeek)) return t('performance.weeklyExamToday', { name })
  if (perWeek <= 0) return t('performance.weeklyCovered', { name })
  return t('performance.weeklyNeed', { name, perDay: formatHours(perDay), perWeek: formatHours(perWeek) })
}

export function sleepSentence(averageHours: number | null) {
  if (averageHours === null) return t('performance.sleepNone')
  return t('performance.sleepAvg', { hours: formatHours(averageHours) })
}

export function stepsSentence(average: number | null) {
  if (average === null) return t('performance.stepsNone')
  return t('performance.stepsAvg', { count: formatCount(average) })
}

export function caloriesSentence(average: number | null) {
  if (average === null) return t('performance.caloriesNone')
  return t('performance.caloriesAvg', { count: formatCount(average) })
}

export function waterSentence(average: number | null) {
  if (average === null) return t('performance.waterNone')
  return t('performance.waterAvg', { count: formatCount(average) })
}

export function moodSentence(label: string | null) {
  if (!label) return t('performance.moodNone')
  return t('performance.moodLatest', { label })
}

export const STATUS_LABEL: Record<ModuleStatus, string> = {
  get done() {
    return t('performance.statusDone')
  },
  get in_progress() {
    return t('performance.statusInProgress')
  },
  get planned() {
    return t('performance.statusPlanned')
  },
}

export const CHAPTER_LABEL = {
  get done() {
    return t('performance.chapterDone')
  },
  get in_progress() {
    return t('performance.chapterInProgress')
  },
  get not_started() {
    return t('performance.chapterNotStarted')
  },
}

export function verdictLabel(verdict: Verdict) {
  return VERDICT_LABEL[verdict]
}

export const MOOD_LABEL = {
  get low() {
    return t('performance.moodLow')
  },
  get okay() {
    return t('performance.moodOkay')
  },
  get good() {
    return t('performance.moodGood')
  },
}
