import type { ModuleStatus, Verdict } from './types'
import { VERDICT_LABEL } from './examRecommendation'

export type Period = 'day' | 'week' | 'term'

const BANNED = /\b(behind|failed|missed|only|streak lost)\b/i

/** Visible copy stays free of failure wording. Throws in dev if a sentence drifts. */
export function assertCalm(text: string) {
  if (BANNED.test(text)) throw new Error(`Failure wording in copy: ${text}`)
  return text
}

export function formatDuration(minutes: number) {
  const whole = Math.max(0, Math.round(minutes))
  const hours = Math.floor(whole / 60)
  const mins = whole % 60
  if (hours === 0) return `${mins} min`
  if (mins === 0) return `${hours} h`
  return `${hours} h ${mins} min`
}

export function formatHours(hours: number) {
  if (!Number.isFinite(hours)) return 'exam day'
  const rounded = Math.round(hours * 10) / 10
  const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)
  return `${text} h`
}

export function formatCount(value: number) {
  return new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 }).format(Math.round(value))
}

export function previousCompareLabel(period: Period) {
  if (period === 'day') return 'Today vs yesterday'
  if (period === 'week') return 'This week vs last'
  return 'This term vs last'
}

export function focusWeekSentence(thisMinutes: number, lastMinutes: number, goalMinutes: number) {
  if (thisMinutes <= 0) return 'No sessions yet this week. One short session gets this started.'
  const time = formatDuration(thisMinutes)
  const goal = goalMinutes > 0 ? `, ${Math.round((thisMinutes / goalMinutes) * 100)}% of the goal` : ''
  if (thisMinutes < lastMinutes) return `${time} this week${goal}. A lighter week is fine.`
  if (thisMinutes > lastMinutes) {
    return `${time} this week${goal}. That's ${formatDuration(thisMinutes - lastMinutes)} more than last week.`
  }
  return `${time} this week${goal}. Level with last week.`
}

export function pomodoroSentence(finished: number, endedEarly: number) {
  const finishedText = finished === 1 ? '1 session finished' : `${finished} sessions finished`
  const earlyText = endedEarly === 1 ? '1 ended early' : `${endedEarly} ended early`
  return `${finishedText}, ${earlyText}. Every start counts as showing up.`
}

export function sessionsSentence(count: number, last: number) {
  if (count <= 0) return 'No sessions yet this week. One short session gets this started.'
  const noun = count === 1 ? 'session' : 'sessions'
  if (count < last) return `${count} ${noun} this week. A lighter week is fine.`
  if (count > last) return `${count} ${noun} this week. Every start counts as showing up.`
  return `${count} ${noun} this week. Level with last week.`
}

export function chaptersSentence(done: number, inProgress: number) {
  const noun = done === 1 ? 'chapter' : 'chapters'
  if (inProgress <= 0) return `${done} ${noun} done.`
  const progress = inProgress === 1 ? '1 is in progress' : `${inProgress} are in progress`
  return `${done} ${noun} done. ${progress}.`
}

export function nextExamSentence(name: string | null, days: number | null) {
  if (!name || days === null) return 'No exam is scheduled this term.'
  if (days === 0) return `${name} is today.`
  if (days === 1) return `${name} is in 1 day.`
  return `${name} is in ${days} days.`
}

export function creditsSentence(earned: number, target: number, modulesLeft: number) {
  const toGo = Math.max(0, target - earned)
  const word = modulesLeft === 1 ? 'module' : 'modules'
  return `${trimNumber(earned)} of ${trimNumber(target)} credits this term. ${trimNumber(toGo)} to go across ${modulesLeft} ${word}.`
}

export function weeklyNeedSentence(name: string, perDay: number, perWeek: number) {
  if (!Number.isFinite(perWeek)) return `${name}: the exam is today and some hours are still open.`
  if (perWeek <= 0) return `${name}: 0 h per week. The tracked hours cover the plan.`
  return `${name}: ${formatHours(perDay)} a day, ${formatHours(perWeek)} a week.`
}

export function sleepSentence(averageHours: number | null) {
  if (averageHours === null) return 'No sleep sample yet.'
  return `Sleep averaged ${formatHours(averageHours)}. Steady sleep helps focus.`
}

export function stepsSentence(average: number | null) {
  if (average === null) return 'No activity sample yet.'
  return `Steps averaged ${formatCount(average)}.`
}

export function caloriesSentence(average: number | null) {
  if (average === null) return 'No calorie sample yet.'
  return `Calories averaged ${formatCount(average)}.`
}

export function waterSentence(average: number | null) {
  if (average === null) return 'No water sample yet.'
  return `Water averaged ${formatCount(average)} ml.`
}

export function moodSentence(label: string | null) {
  if (!label) return 'No mood sample yet.'
  return `Latest mood: ${label}.`
}

export const STATUS_LABEL: Record<ModuleStatus, string> = {
  done: 'Done',
  in_progress: 'In progress',
  planned: 'Planned',
}

export const CHAPTER_LABEL = {
  done: 'Done',
  in_progress: 'In progress',
  not_started: 'Not started',
} as const

export function verdictLabel(verdict: Verdict) {
  return VERDICT_LABEL[verdict]
}

function trimNumber(value: number) {
  const rounded = Math.round(value * 10) / 10
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)
}

export const MOOD_LABEL = { low: 'Low', okay: 'Okay', good: 'Good' } as const
