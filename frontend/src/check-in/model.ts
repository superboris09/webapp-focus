/**
 * Energy and mood check-in rules. Nothing here talks to the network.
 *
 * Suggestion rules are deterministic and use energy only.
 * Mood and the optional note are remembered. They do not change the suggestion.
 *
 * | Energy | Task size | Session                          |
 * | low    | tiny      | 10 minutes                       |
 * | okay   | small     | 15 minutes                       |
 * | great  | bigger    | 25 minutes, a full Pomodoro      |
 *
 * An open task is a Brain Dump item in the task list that is not done.
 * Size is the number of words in that task:
 *
 * | Size   | Words        |
 * | tiny   | 1 to 6       |
 * | small  | 7 to 14      |
 * | bigger | 15 or more   |
 *
 * Up to 3 matching tasks are shown, newest first. If none match, none are invented.
 *
 * A focus session counts for a check-in when all of these are true:
 * - it is a work session with some time elapsed
 * - it started at or after that check-in
 * - it started before the next check-in
 * - it started within 4 hours of that check-in
 * Each session is counted once, for the latest check-in that can claim it.
 *
 * A pattern summary waits until there are at least 3 check-ins.
 * Time of day uses the student's local hour:
 * morning 5–11, afternoon 12–16, evening 17–20, night 21–4.
 */

import { t } from '../i18n/translate'

export const MAX_NOTE_LENGTH = 280
export const GUEST_STORAGE_KEY = 'focus.check-in.guest'
export const PROMPT_STORAGE_KEY = 'focus.check-in.prompt'
export const GUEST_STORAGE_LABEL = 'Saved only on this device.'
export const OFFLINE_STORAGE_LABEL = 'Your account could not be reached. Saved only on this device.'
export const ACCOUNT_STORAGE_LABEL = 'Kept with your account.'
export const DEVICE_SAVE_FAILED = 'This browser could not store that check-in. It is still on this page.'
export const ACCOUNT_SAVE_FAILED =
  'Your account could not be reached, and this browser could not store the check-in. It is still on this page.'
export const ACCOUNT_KEPT_ON_DEVICE = 'Your account could not be reached. Saved only on this device.'
export const NOTE_TOO_LONG = 'That note is a bit long. A short line is enough.'
export const NOTE_INVALID = 'That note could not be saved.'
export const ENERGY_REQUIRED = 'Choose low, okay, or great.'

export const MIN_CHECKINS_FOR_SUMMARY = 3
export const RECENT_LIMIT = 8
export const MATCH_LIMIT = 3
export const FOLLOW_WINDOW_MS = 4 * 60 * 60 * 1000
export const MAX_SUGGESTED_MINUTES = 120

export const ENERGIES = [
  { id: 'low', label: 'Low' },
  { id: 'okay', label: 'Okay' },
  { id: 'great', label: 'Great' },
] as const

export const MOODS = [
  { id: 'calm', label: 'Calm' },
  { id: 'steady', label: 'Steady' },
  { id: 'restless', label: 'Restless' },
  { id: 'tired', label: 'Tired' },
  { id: 'unsure', label: 'Unsure' },
] as const

export const TIME_OF_DAY = [
  { id: 'morning', label: 'Morning' },
  { id: 'afternoon', label: 'Afternoon' },
  { id: 'evening', label: 'Evening' },
  { id: 'night', label: 'Night' },
] as const

export const WEEKDAYS = [
  { id: 1, label: 'Monday' },
  { id: 2, label: 'Tuesday' },
  { id: 3, label: 'Wednesday' },
  { id: 4, label: 'Thursday' },
  { id: 5, label: 'Friday' },
  { id: 6, label: 'Saturday' },
  { id: 0, label: 'Sunday' },
] as const

const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const

export type Energy = (typeof ENERGIES)[number]['id']
export type Mood = (typeof MOODS)[number]['id']
export type TimeOfDay = (typeof TIME_OF_DAY)[number]['id']
export type TaskSize = 'tiny' | 'small' | 'bigger'
export type Mode = 'student' | 'guest' | 'offline'

export type CheckIn = {
  id: string
  energy: Energy
  mood: Mood | null
  note: string | null
  createdAt: string
  /** The account's version of this check-in, when the account has answered. Left off a live save. */
  updatedAt?: string
  moduleId?: string | null
  taskId?: string | null
}

export type CheckInDraft = {
  energy: Energy | null
  mood: Mood | null
  note: string
  moduleId?: string | null
  taskId?: string | null
}

export type OpenTask = {
  id: string
  text: string
  createdAt: string
}

export type Suggestion = {
  energy: Energy
  size: TaskSize
  sizeLabel: string
  minutes: number
  summary: string
  tasks: OpenTask[]
}

export type EnergyCounts = {
  low: number
  okay: number
  great: number
}

export type FocusPoint = {
  id: string
  mode: 'work' | 'pause'
  startedAt: string
  elapsedSeconds: number
}

export type InsightRow = {
  id: string
  label: string
  counts: EnergyCounts
  total: number
}

export type InsightSummary = {
  ready: boolean
  total: number
  recent: CheckIn[]
  byTime: InsightRow[]
  byWeekday: InsightRow[]
  sessionsByEnergy: Array<{ energy: Energy; label: string; sessions: number }>
}

export type SuggestedClock = {
  hours: string
  minutes: string
  seconds: string
  total: number
}

const SUGGESTION_RULES: Record<Energy, { size: TaskSize; minutes: number }> = {
  low: { size: 'tiny', minutes: 10 },
  okay: { size: 'small', minutes: 15 },
  great: { size: 'bigger', minutes: 25 },
}

function suggestionCopy(energy: Energy): { sizeLabel: string; summary: string } {
  if (energy === 'low') return { sizeLabel: t('checkIn.sizeTiny'), summary: t('checkIn.summaryLow') }
  if (energy === 'okay') return { sizeLabel: t('checkIn.sizeSmall'), summary: t('checkIn.summaryOkay') }
  return { sizeLabel: t('checkIn.sizeBigger'), summary: t('checkIn.summaryGreat') }
}

export function isEnergy(value: unknown): value is Energy {
  return value === 'low' || value === 'okay' || value === 'great'
}

export function isMood(value: unknown): value is Mood {
  return value === 'calm' || value === 'steady' || value === 'restless' || value === 'tired' || value === 'unsure'
}

export function storageLabel(mode: Mode, guest = false): string {
  if (guest) return t('auth.guestNotice')
  if (mode === 'student') return t('checkIn.accountStorage')
  if (mode === 'offline') return t('checkIn.offlineStorage')
  return t('checkIn.guestStorage')
}

export function energyLabel(energy: Energy): string {
  if (energy === 'low') return t('checkIn.energyLow')
  if (energy === 'okay') return t('checkIn.energyOkay')
  if (energy === 'great') return t('checkIn.energyGreat')
  return t('checkIn.energyFallback')
}

export function moodLabel(mood: Mood): string {
  if (mood === 'calm') return t('checkIn.moodCalm')
  if (mood === 'steady') return t('checkIn.moodSteady')
  if (mood === 'restless') return t('checkIn.moodRestless')
  if (mood === 'tired') return t('checkIn.moodTired')
  if (mood === 'unsure') return t('checkIn.moodUnsure')
  return t('checkIn.moodFallback')
}

export function timeOfDayLabel(id: TimeOfDay): string {
  if (id === 'morning') return t('checkIn.morning')
  if (id === 'afternoon') return t('checkIn.afternoon')
  if (id === 'evening') return t('checkIn.evening')
  return t('checkIn.night')
}

export function weekdayLabel(id: number): string {
  if (id === 1) return t('checkIn.monday')
  if (id === 2) return t('checkIn.tuesday')
  if (id === 3) return t('checkIn.wednesday')
  if (id === 4) return t('checkIn.thursday')
  if (id === 5) return t('checkIn.friday')
  if (id === 6) return t('checkIn.saturday')
  return t('checkIn.sunday')
}

export function emptyDraft(): CheckInDraft {
  return { energy: null, mood: null, note: '' }
}

export function selectEnergy(draft: CheckInDraft, energy: Energy): CheckInDraft {
  return { ...draft, energy }
}

export function selectMood(draft: CheckInDraft, mood: Mood | null): CheckInDraft {
  return { ...draft, mood }
}

export function setNote(draft: CheckInDraft, note: string): CheckInDraft {
  return { ...draft, note }
}

export function parseNote(value: string): { ok: true; note: string | null } | { ok: false; message: string } {
  const note = value.trim()
  if (note.length === 0) return { ok: true, note: null }
  if (note.includes('\0')) return { ok: false, message: t('checkIn.noteInvalid') }
  if ([...note].length > MAX_NOTE_LENGTH) return { ok: false, message: t('checkIn.noteTooLong') }
  return { ok: true, note }
}

/** A finished check-in. Skipping is separate and stores nothing. */
export function completeCheckIn(
  draft: CheckInDraft,
  createdAt: string,
  id: string,
): { ok: true; checkIn: CheckIn } | { ok: false; message: string } {
  if (!draft.energy) return { ok: false, message: t('checkIn.energyRequired') }
  const note = parseNote(draft.note)
  if (!note.ok) return note
  return {
    ok: true,
    checkIn: {
      id,
      energy: draft.energy,
      mood: draft.mood,
      note: note.note,
      createdAt,
      ...(draft.moduleId || draft.taskId ? { moduleId: draft.moduleId ?? null, taskId: draft.taskId ?? null } : {}),
    },
  }
}

/** Skip leaves storage alone. There is no skipped row to keep. */
export function skipCheckIn(): { skipped: true; checkIn: null } {
  return { skipped: true, checkIn: null }
}

export function wordCount(text: string): number {
  const trimmed = text.trim()
  if (trimmed.length === 0) return 0
  return trimmed.split(/\s+/).length
}

export function taskSize(text: string): TaskSize | null {
  const words = wordCount(text)
  if (words <= 0) return null
  if (words <= 6) return 'tiny'
  if (words <= 14) return 'small'
  return 'bigger'
}

export function openTasks(
  items: readonly { id: string; text: string; bucket: string; done: boolean; createdAt: string }[],
): OpenTask[] {
  return items
    .filter((item) => item.bucket === 'task' && item.done !== true && item.text.trim().length > 0)
    .map((item) => ({ id: item.id, text: item.text.trim(), createdAt: item.createdAt }))
    .sort(byNewestTask)
}

export function matchingTasks(tasks: readonly OpenTask[], size: TaskSize): OpenTask[] {
  return tasks.filter((task) => taskSize(task.text) === size).sort(byNewestTask).slice(0, MATCH_LIMIT)
}

export function suggest(energy: Energy, tasks: readonly OpenTask[]): Suggestion {
  const rule = SUGGESTION_RULES[energy]
  const copy = suggestionCopy(energy)
  return {
    energy,
    size: rule.size,
    sizeLabel: copy.sizeLabel,
    minutes: rule.minutes,
    summary: copy.summary,
    tasks: matchingTasks(tasks, rule.size),
  }
}

export function timerHref(minutes: number): string {
  return `/timer?minutes=${minutes}`
}

export function taskFitCopy(suggestion: Suggestion): string {
  if (suggestion.tasks.length === 0) {
    return t('checkIn.noMatchingTask')
  }
  return suggestion.tasks.length === 1 ? t('checkIn.oneFittingTask') : t('checkIn.fittingTasks')
}

/** Minutes from the timer address. Only a whole number from 1 to 120 is accepted. */
export function suggestedClock(value: string | null): SuggestedClock | null {
  if (value === null) return null
  const trimmed = value.trim()
  if (!/^\d{1,3}$/.test(trimmed)) return null
  const totalMinutes = Number(trimmed)
  if (!Number.isInteger(totalMinutes) || totalMinutes < 1 || totalMinutes > MAX_SUGGESTED_MINUTES) return null
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  return {
    hours: String(hours),
    minutes: String(minutes),
    seconds: '0',
    total: totalMinutes * 60,
  }
}

export function readPromptEnabled(storage: { getItem(key: string): string | null }): boolean {
  try {
    return storage.getItem(PROMPT_STORAGE_KEY) !== 'off'
  } catch {
    return true
  }
}

export function writePromptEnabled(
  storage: { setItem(key: string, value: string): void },
  enabled: boolean,
): { ok: true } | { ok: false } {
  try {
    storage.setItem(PROMPT_STORAGE_KEY, enabled ? 'on' : 'off')
    return { ok: true }
  } catch {
    return { ok: false }
  }
}

/**
 * The timer reminder is optional. It stays out of the way when the timer is
 * already going, when the student just arrived with a suggested length, when
 * they dismissed it, or when they turned it off.
 */
export function shouldShowTimerPrompt(input: {
  enabled: boolean
  dismissed: boolean
  timerBusy: boolean
  suggestedMinutes: number | null
}): boolean {
  if (!input.enabled || input.dismissed || input.timerBusy) return false
  if (input.suggestedMinutes !== null) return false
  return true
}

export function insightsEmptyCopy(total: number): { title: string; detail: string } {
  if (total <= 0) {
    return {
      title: t('checkIn.emptyTitle'),
      detail: t('checkIn.emptyDetail'),
    }
  }
  return {
    title: t('checkIn.earlyTitle'),
    detail: t('checkIn.earlyDetail', { count: total }),
  }
}

export function timeOfDay(hour: number): TimeOfDay {
  if (hour >= 5 && hour < 12) return 'morning'
  if (hour >= 12 && hour < 17) return 'afternoon'
  if (hour >= 17 && hour < 21) return 'evening'
  return 'night'
}

export function localParts(iso: string, timeZone: string): { hour: number; weekday: number } | null {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null
  let parts: Intl.DateTimeFormatPart[]
  try {
    parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: '2-digit',
      hourCycle: 'h23',
      weekday: 'short',
    }).formatToParts(date)
  } catch {
    return null
  }
  const hourText = parts.find((part) => part.type === 'hour')?.value
  const weekdayText = parts.find((part) => part.type === 'weekday')?.value
  if (!hourText || !weekdayText) return null
  const hour = Number(hourText)
  const weekday = WEEKDAY_NAMES.indexOf(weekdayText as (typeof WEEKDAY_NAMES)[number])
  if (!Number.isInteger(hour) || hour < 0 || hour > 23 || weekday < 0) return null
  return { hour, weekday }
}

export function emptyCounts(): EnergyCounts {
  return { low: 0, okay: 0, great: 0 }
}

export function summarizeCheckIns(
  checkIns: readonly CheckIn[],
  sessions: readonly FocusPoint[],
  timeZone: string,
): InsightSummary {
  const byTime = new Map<TimeOfDay, EnergyCounts>(TIME_OF_DAY.map((item) => [item.id, emptyCounts()]))
  const byWeekday = new Map<number, EnergyCounts>(WEEKDAYS.map((item) => [item.id, emptyCounts()]))
  for (const checkIn of checkIns) {
    const parts = localParts(checkIn.createdAt, timeZone)
    if (!parts) continue
    addCount(byTime.get(timeOfDay(parts.hour)), checkIn.energy)
    addCount(byWeekday.get(parts.weekday), checkIn.energy)
  }
  const sessionsByEnergy = new Map<Energy, number>(ENERGIES.map((item) => [item.id, 0]))
  for (const session of sessions) {
    const energy = energyForSession(session, checkIns)
    if (!energy) continue
    sessionsByEnergy.set(energy, (sessionsByEnergy.get(energy) ?? 0) + 1)
  }
  const recent = [...checkIns].sort(byNewestCheckIn).slice(0, RECENT_LIMIT)
  return {
    ready: checkIns.length >= MIN_CHECKINS_FOR_SUMMARY,
    total: checkIns.length,
    recent,
    byTime: TIME_OF_DAY.map((item) => toRow(item.id, item.label, byTime.get(item.id) ?? emptyCounts())),
    byWeekday: WEEKDAYS.map((item) => toRow(String(item.id), item.label, byWeekday.get(item.id) ?? emptyCounts())),
    sessionsByEnergy: ENERGIES.map((item) => ({
      energy: item.id,
      label: item.label,
      sessions: sessionsByEnergy.get(item.id) ?? 0,
    })),
  }
}

export function sessionsCaption(source: 'server' | 'visit' | 'unavailable'): string {
  if (source === 'server') return t('checkIn.sessionsServer')
  if (source === 'visit') return t('checkIn.sessionsVisit')
  return t('checkIn.sessionsUnavailable')
}

/**
 * The latest check-in that can claim a work session.
 * The session must start at or after that check-in, and within 4 hours.
 * A later check-in wins when both are in range. Exactly 4 hours still counts.
 */
export function energyForSession(session: FocusPoint, checkIns: readonly CheckIn[]): Energy | null {
  if (session.mode !== 'work' || session.elapsedSeconds <= 0) return null
  const started = Date.parse(session.startedAt)
  if (Number.isNaN(started)) return null
  const ordered = [...checkIns].sort(byNewestCheckIn)
  for (const checkIn of ordered) {
    const at = Date.parse(checkIn.createdAt)
    if (Number.isNaN(at) || started < at) continue
    if (started - at > FOLLOW_WINDOW_MS) continue
    return checkIn.energy
  }
  return null
}

function addCount(counts: EnergyCounts | undefined, energy: Energy): void {
  if (!counts) return
  counts[energy] += 1
}

function toRow(id: string, label: string, counts: EnergyCounts): InsightRow {
  return { id, label, counts, total: counts.low + counts.okay + counts.great }
}

function byNewestCheckIn(left: CheckIn, right: CheckIn): number {
  if (left.createdAt !== right.createdAt) return left.createdAt < right.createdAt ? 1 : -1
  return left.id < right.id ? 1 : left.id > right.id ? -1 : 0
}

function byNewestTask(left: OpenTask, right: OpenTask): number {
  if (left.createdAt !== right.createdAt) return left.createdAt < right.createdAt ? 1 : -1
  return left.id < right.id ? 1 : left.id > right.id ? -1 : 0
}
