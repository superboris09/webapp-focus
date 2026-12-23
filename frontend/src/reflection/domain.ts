/**
 * Weekly reflection rules. Nothing here talks to the database.
 *
 * Week membership uses `week.ts`: Monday 00:00 inclusive, next Monday 00:00
 * exclusive, in the student's IANA time zone.
 *
 * Focus
 * - Count a session only when it is a stopped work timer with elapsed time,
 *   and it started inside the week.
 * - Pause timers are breaks. A timer that is still running is left out.
 * - Total focus time is the sum of those elapsed seconds.
 * - The best day is the civil day with the most elapsed seconds.
 *   A tie keeps the earlier day. No elapsed time means there is no best day.
 *
 * Brain dump
 * - Thoughts captured: created inside the week, whatever the bucket is now.
 * - Tasks created: bucket is task and created inside the week.
 *   The app does not store when a bucket changed, so an older thought turned
 *   into a task this week is not counted here.
 * - Tasks completed: bucket is task, done, and updated inside the week.
 *   Any later edit of a done task also updates that timestamp.
 * - Thoughts saved as notes: bucket is note, and created or updated inside
 *   the week.
 * - Open tasks carried into next week: bucket is task, not done, and created
 *   before the week ends. Done is the current flag. There is no done-at history.
 *
 * Energy and mood
 * - Check-ins are those created inside the week.
 * - A focus session follows the latest check-in when all of these are true:
 *   it is a counted work session, it started at or after that check-in, and
 *   it started within 4 hours. Exactly 4 hours still counts.
 *   Only this week's check-ins are offered, so a session does not follow last
 *   week's check-in.
 *   This is the same rule as `energyForSession` in frontend/src/check-in/model.ts.
 * - Highest energy ranks Great above Okay above Low.
 *   Among check-ins at that rank, the time of day with the most of them wins.
 *   A tie keeps the earlier part of the day (morning, afternoon, evening, night).
 *   A weekday is named only when one weekday has strictly more of them.
 * - Time of day uses the local hour: morning 5–11, afternoon 12–16,
 *   evening 17–20, night 21–4. Same bands as check-in.
 *
 * Notes
 * - Notes created inside the week, still not deleted.
 * - Their counts stay out of the sentence when the caller does not know them.
 *
 * Summary sentence
 * - Quiet (nothing counted): "A quiet week. That is allowed. You can still
 *   leave a short note for next week."
 * - Zero focus sessions, but something else happened: lead with
 *   "Showing up counts."
 * - One focus session: state the fact, then "Showing up counts."
 * - Two or more: state the fact, with no extra praise.
 * - Then, when they apply: focus time, best day, brain dump counts,
 *   open tasks, energy, notes added.
 * - The sentence never uses praise or shame. See `summaryTone`.
 */

import { energyForSession as claimEnergy, type CheckIn } from '../check-in/model'
import { t } from '../i18n/translate'
import { currentWeekStart, dayIndexInWeek, instantInWeek, weekWindow, zonedParts, type WeekWindow } from './week'

export const MAX_TEXT_LENGTH = 2000
export const MAX_FOCUS_TASKS = 2
export const OPEN_TASK_LIMIT = 50
export const NOTE_LIST_LIMIT = 30
export const FOLLOW_WINDOW_MS = 4 * 60 * 60 * 1000

export const WEEK_INVALID = 'Choose a week that starts on Monday.'
export const ZONE_INVALID = 'The time zone could not be read.'
export const TEXT_TOO_LONG = 'That note is a bit long. A few sentences are enough.'
export const TEXT_INVALID = 'That note could not be saved.'
export const TASKS_INVALID = 'Choose one or two tasks.'
export const BODY_INVALID = 'That reflection could not be saved. It is still on this page.'

const ENERGY_LABEL = { low: 'Low', okay: 'Okay', great: 'Great' } as const
const MOOD_LABEL = {
  calm: 'Calm',
  steady: 'Steady',
  restless: 'Restless',
  tired: 'Tired',
  unsure: 'Unsure',
} as const
const TIME_ORDER = ['morning', 'afternoon', 'evening', 'night'] as const
const WEEKDAY_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const TIMESTAMP_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/
const BANNED = /\b(amazing|proud|crushed|crushing|streak|behind|failed|missed|guilt|shame|lazy|only)\b/i

export type Energy = keyof typeof ENERGY_LABEL
export type Mood = keyof typeof MOOD_LABEL
export type TimeOfDay = (typeof TIME_ORDER)[number]

export type FocusFact = {
  id: string
  mode: 'work' | 'pause'
  status: 'running' | 'stopped'
  startedAt: string
  elapsedSeconds: number
}

export type BrainBucket = 'inbox' | 'task' | 'note' | 'discarded'

export type BrainFact = {
  id: string
  text: string
  bucket: BrainBucket
  done: boolean
  createdAt: string
  updatedAt: string
}

export type CheckInFact = {
  id: string
  energy: Energy
  mood: Mood | null
  note: string | null
  createdAt: string
}

export type NoteFact = {
  id: string
  name: string
  createdAt: string
}

export type WeekFacts = {
  focus: readonly FocusFact[]
  brain: readonly BrainFact[]
  checkIns: readonly CheckInFact[]
  notes: readonly NoteFact[]
}

export type ReflectionView = {
  weekStart: string
  wentWell: string | null
  wasHard: string | null
  tryNext: string | null
  focusTaskIds: string[]
  createdAt: string
  updatedAt: string
}

export type FocusTaskView = { id: string; text: string | null }

export type WeekSummary = {
  weekStart: string
  weekEnd: string
  timeZone: string
  days: Array<{ date: string; label: string }>
  sentence: string
  quiet: boolean
  lowWeek: boolean
  focus: {
    sessionsCompleted: number
    totalSeconds: number
    bestDay: { date: string; label: string; seconds: number } | null
    days: Array<{ date: string; label: string; seconds: number; sessions: number }>
  }
  brainDump: {
    thoughtsCaptured: number
    tasksCreated: number
    tasksCompleted: number
    notesSaved: number
    openTaskCount: number
    openTasks: Array<{ id: string; text: string }>
  }
  checkIn: {
    total: number
    distribution: Record<Energy, number>
    highest: { energy: Energy; label: string; when: string } | null
    items: Array<{
      id: string
      energy: Energy
      energyLabel: string
      mood: Mood | null
      moodLabel: string | null
      note: string | null
      createdAt: string
      dayLabel: string
    }>
    sessionsByEnergy: Array<{ energy: Energy; label: string; sessions: number }>
  }
  notes:
    | { available: true; count: number; created: Array<{ id: string; name: string; createdAt: string }> }
    | { available: false; reason: 'guest' | 'unavailable' }
  reflection: (ReflectionView & { focusTasks: FocusTaskView[] }) | null
}

export type ReflectionInput = {
  weekStart: string
  timeZone: string
  window: WeekWindow
  wentWell: string | null
  wasHard: string | null
  tryNext: string | null
  focusTaskIds: string[]
  keepNewer: boolean
  updatedAt: string | null
}

export function summaryTone(sentence: string): boolean {
  return !BANNED.test(sentence)
}

export function parseWeekQuery(
  weekStart: unknown,
  timeZone: unknown,
  nowMs: number,
): { ok: true; value: { weekStart: string; timeZone: string; window: WeekWindow } } | { ok: false; message: string } {
  if (typeof timeZone !== 'string' || timeZone.trim() !== timeZone || !weekWindow('2026-11-16', timeZone)) {
    return { ok: false, message: ZONE_INVALID }
  }
  let monday = weekStart
  if (monday === undefined || monday === null || monday === '') {
    const current = currentWeekStart(nowMs, timeZone)
    if (!current) return { ok: false, message: WEEK_INVALID }
    monday = current
  }
  if (typeof monday !== 'string') return { ok: false, message: WEEK_INVALID }
  const window = weekWindow(monday, timeZone)
  if (!window) return { ok: false, message: WEEK_INVALID }
  return { ok: true, value: { weekStart: window.weekStart, timeZone, window } }
}

export function parseReflectionBody(
  body: unknown,
  nowMs: number,
): { ok: true; value: ReflectionInput } | { ok: false; message: string } {
  if (!isRecord(body)) return { ok: false, message: BODY_INVALID }
  const week = parseWeekQuery(body.weekStart, body.timeZone, nowMs)
  if (!week.ok) return week
  const wentWell = readOptionalText(body, 'wentWell')
  if (!wentWell.ok) return wentWell
  const wasHard = readOptionalText(body, 'wasHard')
  if (!wasHard.ok) return wasHard
  const tryNext = readOptionalText(body, 'tryNext')
  if (!tryNext.ok) return tryNext
  const tasks = readTasks(body)
  if (!tasks.ok) return tasks
  let keepNewer = false
  if (Object.hasOwn(body, 'keepNewer')) {
    if (body.keepNewer !== true && body.keepNewer !== false) return { ok: false, message: BODY_INVALID }
    keepNewer = body.keepNewer
  }
  let updatedAt: string | null = null
  if (keepNewer) {
    if (typeof body.updatedAt !== 'string' || !TIMESTAMP_RE.test(body.updatedAt)) {
      return { ok: false, message: BODY_INVALID }
    }
    const parsed = Date.parse(body.updatedAt)
    if (Number.isNaN(parsed)) return { ok: false, message: BODY_INVALID }
    updatedAt = new Date(parsed).toISOString()
  }
  return {
    ok: true,
    value: {
      weekStart: week.value.weekStart,
      timeZone: week.value.timeZone,
      window: week.value.window,
      wentWell: wentWell.value,
      wasHard: wasHard.value,
      tryNext: tryNext.value,
      focusTaskIds: tasks.value,
      keepNewer,
      updatedAt,
    },
  }
}

export function buildWeekSummary(
  week: WeekWindow,
  facts: WeekFacts,
  reflection: ReflectionView | null,
  options: { notesKnown?: boolean; notesReason?: 'guest' | 'unavailable' } = {},
): WeekSummary {
  const notesKnown = options.notesKnown !== false
  const notesReason = options.notesReason ?? 'guest'
  const focusRows = facts.focus.filter((row) => countedFocus(row, week))
  const daySeconds = [0, 0, 0, 0, 0, 0, 0]
  const daySessions = [0, 0, 0, 0, 0, 0, 0]
  let totalSeconds = 0
  for (const row of focusRows) {
    const index = dayIndexInWeek(row.startedAt, week)
    if (index === null) continue
    const seconds = daySeconds[index] ?? 0
    const sessions = daySessions[index] ?? 0
    daySeconds[index] = seconds + row.elapsedSeconds
    daySessions[index] = sessions + 1
    totalSeconds += row.elapsedSeconds
  }
  let bestIndex: number | null = null
  for (let index = 0; index < daySeconds.length; index += 1) {
    const seconds = daySeconds[index] ?? 0
    if (seconds <= 0) continue
    if (bestIndex === null || seconds > (daySeconds[bestIndex] ?? 0)) bestIndex = index
  }
  const bestDay =
    bestIndex === null
      ? null
      : {
          date: week.days[bestIndex]?.date ?? week.weekStart,
          label: week.days[bestIndex]?.label ?? 'Monday',
          seconds: daySeconds[bestIndex] ?? 0,
        }

  let thoughtsCaptured = 0
  let tasksCreated = 0
  let tasksCompleted = 0
  let notesSaved = 0
  const open: BrainFact[] = []
  for (const item of facts.brain) {
    const created = instantInWeek(item.createdAt, week)
    const updated = instantInWeek(item.updatedAt, week)
    if (created) thoughtsCaptured += 1
    if (item.bucket === 'task' && created) tasksCreated += 1
    if (item.bucket === 'task' && item.done && updated) tasksCompleted += 1
    if (item.bucket === 'note' && (created || updated)) notesSaved += 1
    if (item.bucket === 'task' && !item.done && createdBeforeEnd(item.createdAt, week)) open.push(item)
  }
  open.sort(byNewestBrain)
  const checkIns = facts.checkIns
    .filter((item) => instantInWeek(item.createdAt, week))
    .sort(byOldestCheckIn)
  const distribution: Record<Energy, number> = { low: 0, okay: 0, great: 0 }
  for (const item of checkIns) distribution[item.energy] += 1
  const highest = highestEnergy(checkIns, week)
  const followed = sessionsByEnergy(focusRows, checkIns)
  const createdNotes = facts.notes
    .filter((item) => instantInWeek(item.createdAt, week))
    .sort((left, right) => (left.createdAt < right.createdAt ? -1 : left.createdAt > right.createdAt ? 1 : left.id < right.id ? -1 : 1))
  const sameEnergy = checkIns.length > 0 && checkIns.every((item) => item.energy === checkIns[0]?.energy)
  const sentence = buildSentence({
    sessions: focusRows.length,
    totalSeconds,
    bestDayLabel: bestDay?.label ?? null,
    thoughts: thoughtsCaptured,
    tasksCreated,
    tasksCompleted,
    notesSaved,
    openTasks: open.length,
    checkIns: checkIns.length,
    sameEnergyLabel: sameEnergy ? energyDisplay(checkIns[0]?.energy ?? 'okay') : null,
    highestWhen: highest?.when ?? null,
    highestLabel: highest ? energyDisplay(highest.energy) : null,
    notesCreated: notesKnown ? createdNotes.length : 0,
    notesKnown,
  })
  const brainById = new Map(facts.brain.map((item) => [item.id, item]))
  return {
    weekStart: week.weekStart,
    weekEnd: week.weekEnd,
    timeZone: week.timeZone,
    days: week.days.map((day) => ({ date: day.date, label: day.label })),
    sentence: sentence.sentence,
    quiet: sentence.quiet,
    lowWeek: sentence.lowWeek,
    focus: {
      sessionsCompleted: focusRows.length,
      totalSeconds,
      bestDay,
      days: week.days.map((day, index) => ({
        date: day.date,
        label: day.label,
        seconds: daySeconds[index] ?? 0,
        sessions: daySessions[index] ?? 0,
      })),
    },
    brainDump: {
      thoughtsCaptured,
      tasksCreated,
      tasksCompleted,
      notesSaved,
      openTaskCount: open.length,
      openTasks: open.slice(0, OPEN_TASK_LIMIT).map((item) => ({ id: item.id, text: item.text })),
    },
    checkIn: {
      total: checkIns.length,
      distribution,
      highest,
      items: checkIns.map((item) => {
        const index = dayIndexInWeek(item.createdAt, week)
        return {
          id: item.id,
          energy: item.energy,
          energyLabel: ENERGY_LABEL[item.energy],
          mood: item.mood,
          moodLabel: item.mood ? MOOD_LABEL[item.mood] : null,
          note: item.note,
          createdAt: item.createdAt,
          dayLabel: index === null ? 'This week' : (week.days[index]?.label ?? 'This week'),
        }
      }),
      sessionsByEnergy: (['low', 'okay', 'great'] as const).map((energy) => ({
        energy,
        label: ENERGY_LABEL[energy],
        sessions: followed[energy],
      })),
    },
    notes: notesKnown
      ? {
          available: true,
          count: createdNotes.length,
          created: createdNotes.slice(0, NOTE_LIST_LIMIT).map((item) => ({
            id: item.id,
            name: item.name,
            createdAt: item.createdAt,
          })),
        }
      : { available: false, reason: notesReason },
    reflection: reflection
      ? {
          ...reflection,
          focusTasks: reflection.focusTaskIds.map((id) => ({
            id,
            text: brainById.get(id)?.text ?? null,
          })),
        }
      : null,
  }
}

export function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds))
  const hours = Math.floor(safe / 3600)
  const minutes = Math.floor((safe % 3600) / 60)
  const seconds = safe % 60
  if (hours > 0 && minutes > 0) return t('reflection.durationHrMin', { hours, minutes })
  if (hours > 0) return t('reflection.durationHr', { count: hours })
  if (minutes > 0 && seconds > 0 && hours === 0) return t('reflection.durationMinSec', { minutes, seconds })
  if (minutes > 0) return t('reflection.durationMin', { count: minutes })
  return t('reflection.durationSec', { count: seconds })
}

export function dayLabel(label: string): string {
  switch (label) {
    case 'Monday':
      return t('reflection.monday')
    case 'Tuesday':
      return t('reflection.tuesday')
    case 'Wednesday':
      return t('reflection.wednesday')
    case 'Thursday':
      return t('reflection.thursday')
    case 'Friday':
      return t('reflection.friday')
    case 'Saturday':
      return t('reflection.saturday')
    case 'Sunday':
      return t('reflection.sunday')
    default:
      return label
  }
}

export function energyDisplay(energy: Energy): string {
  if (energy === 'low') return t('reflection.energyLow')
  if (energy === 'okay') return t('reflection.energyOkay')
  return t('reflection.energyGreat')
}

export function moodDisplay(mood: Mood): string {
  if (mood === 'calm') return t('reflection.moodCalm')
  if (mood === 'steady') return t('reflection.moodSteady')
  if (mood === 'restless') return t('reflection.moodRestless')
  if (mood === 'tired') return t('reflection.moodTired')
  return t('reflection.moodUnsure')
}

export function timeOfDay(hour: number): TimeOfDay {
  if (hour >= 5 && hour < 12) return 'morning'
  if (hour >= 12 && hour < 17) return 'afternoon'
  if (hour >= 17 && hour < 21) return 'evening'
  return 'night'
}

/**
 * Same claim rule as frontend `energyForSession`.
 * Newest check-in first. The first check-in that started at or before the
 * session, within 4 hours, wins.
 */
export function energyForSession(session: FocusFact, checkIns: readonly CheckInFact[]): Energy | null {
  if (session.status !== 'stopped') return null
  return claimEnergy(
    {
      id: session.id,
      mode: session.mode,
      startedAt: session.startedAt,
      elapsedSeconds: session.elapsedSeconds,
    },
    checkIns as readonly CheckIn[],
  )
}

function countedFocus(row: FocusFact, week: WeekWindow): boolean {
  return row.mode === 'work' && row.status === 'stopped' && row.elapsedSeconds > 0 && dayIndexInWeek(row.startedAt, week) !== null
}

function createdBeforeEnd(iso: string, week: WeekWindow): boolean {
  const ms = Date.parse(iso)
  return !Number.isNaN(ms) && ms < week.endMs
}

function sessionsByEnergy(focus: readonly FocusFact[], checkIns: readonly CheckInFact[]): Record<Energy, number> {
  const counts: Record<Energy, number> = { low: 0, okay: 0, great: 0 }
  for (const session of focus) {
    const energy = energyForSession(session, checkIns)
    if (energy) counts[energy] += 1
  }
  return counts
}

function highestEnergy(
  checkIns: readonly CheckInFact[],
  week: WeekWindow,
): { energy: Energy; label: string; when: string } | null {
  if (checkIns.length === 0) return null
  const rank = { low: 0, okay: 1, great: 2 } as const
  let top: 0 | 1 | 2 = 0
  for (const item of checkIns) top = Math.max(top, rank[item.energy]) as 0 | 1 | 2
  const energy: Energy = top === 2 ? 'great' : top === 1 ? 'okay' : 'low'
  const subset = checkIns.filter((item) => item.energy === energy)
  const timeCounts: Record<TimeOfDay, number> = { morning: 0, afternoon: 0, evening: 0, night: 0 }
  const weekdayCounts = new Map<number, number>()
  for (const item of subset) {
    const parts = zonedHourWeekday(item.createdAt, week.timeZone)
    if (!parts) continue
    timeCounts[timeOfDay(parts.hour)] += 1
    weekdayCounts.set(parts.weekday, (weekdayCounts.get(parts.weekday) ?? 0) + 1)
  }
  let bestTime: TimeOfDay | null = null
  let bestTimeCount = 0
  for (const id of TIME_ORDER) {
    const count = timeCounts[id]
    if (count > bestTimeCount) {
      bestTime = id
      bestTimeCount = count
    }
  }
  let bestWeekday: number | null = null
  let bestWeekdayCount = 0
  let weekdayTie = false
  for (const [weekday, count] of weekdayCounts) {
    if (count > bestWeekdayCount) {
      bestWeekday = weekday
      bestWeekdayCount = count
      weekdayTie = false
    } else if (count === bestWeekdayCount) weekdayTie = true
  }
  const dayName = !weekdayTie && bestWeekday !== null ? WEEKDAY_FULL[bestWeekday] ?? null : null
  let when = ''
  if (bestTime && dayName) when = t('reflection.whenDayTime', { day: dayLabel(dayName), time: t(`reflection.${bestTime}`) })
  else if (bestTime) when = t('reflection.whenTime', { time: t(`reflection.${bestTime}`) })
  return { energy, label: ENERGY_LABEL[energy], when }
}

function buildSentence(input: {
  sessions: number
  totalSeconds: number
  bestDayLabel: string | null
  thoughts: number
  tasksCreated: number
  tasksCompleted: number
  notesSaved: number
  openTasks: number
  checkIns: number
  sameEnergyLabel: string | null
  highestWhen: string | null
  highestLabel: string | null
  notesCreated: number
  notesKnown: boolean
}): { sentence: string; quiet: boolean; lowWeek: boolean } {
  const noActivity =
    input.sessions === 0 &&
    input.thoughts === 0 &&
    input.tasksCreated === 0 &&
    input.tasksCompleted === 0 &&
    input.notesSaved === 0 &&
    input.openTasks === 0 &&
    input.checkIns === 0
  const quiet = noActivity && input.notesCreated === 0 && input.notesKnown
  const deviceQuiet = noActivity && !input.notesKnown
  if (quiet) return { sentence: t('reflection.quiet'), quiet: true, lowWeek: false }
  if (deviceQuiet) return { sentence: t('reflection.quietDevice'), quiet: true, lowWeek: false }
  const parts: string[] = []
  if (input.sessions <= 0) parts.push(t('reflection.showingUp'))
  else if (input.sessions === 1) parts.push(t('reflection.finishedOne'))
  else parts.push(t('reflection.finishedMany', { count: input.sessions }))
  if (input.totalSeconds > 0) parts.push(t('reflection.focusTimeWas', { duration: formatDuration(input.totalSeconds) }))
  if (input.bestDayLabel) parts.push(t('reflection.bestDayMost', { day: dayLabel(input.bestDayLabel) }))
  const brain = brainClause(input.thoughts, input.tasksCreated, input.tasksCompleted, input.notesSaved)
  if (brain) parts.push(brain)
  if (input.openTasks > 0) parts.push(t('reflection.openTaskCarry', { count: input.openTasks }))
  if (input.checkIns > 0) {
    if (input.sameEnergyLabel) parts.push(t('reflection.energyStayed', { label: input.sameEnergyLabel }))
    else if (input.highestWhen) parts.push(t('reflection.energyHighestWhen', { when: input.highestWhen }))
    else if (input.highestLabel) parts.push(t('reflection.energyHighestAt', { label: input.highestLabel }))
  }
  if (input.notesCreated > 0) parts.push(t('reflection.notesAdded', { count: input.notesCreated }))
  return { sentence: parts.join(' '), quiet: false, lowWeek: input.sessions < 2 }
}

function brainClause(thoughts: number, tasksCreated: number, tasksCompleted: number, notesSaved: number): string | null {
  const parts: string[] = []
  if (thoughts > 0) parts.push(t('reflection.thoughtCount', { count: thoughts }))
  if (tasksCreated > 0) parts.push(t('reflection.taskCreated', { count: tasksCreated }))
  if (tasksCompleted > 0) parts.push(t('reflection.taskCompleted', { count: tasksCompleted }))
  if (notesSaved > 0) parts.push(t('reflection.thoughtSaved', { count: notesSaved }))
  if (parts.length === 0) return null
  return t('reflection.brainPrefix', { parts: joinAnd(parts) })
}

function joinAnd(parts: string[]): string {
  if (parts.length <= 1) return parts[0] ?? ''
  if (parts.length === 2) return t('reflection.joinTwo', { first: parts[0] ?? '', second: parts[1] ?? '' })
  return t('reflection.joinMany', { rest: parts.slice(0, -1).join(', '), last: parts[parts.length - 1] ?? '' })
}

export function displaySentence(summary: WeekSummary): string {
  const sameEnergy =
    summary.checkIn.total > 0 &&
    (['low', 'okay', 'great'] as const).filter((energy) => summary.checkIn.distribution[energy] > 0).length === 1
  const onlyEnergy = (['low', 'okay', 'great'] as const).find((energy) => summary.checkIn.distribution[energy] === summary.checkIn.total)
  return buildSentence({
    sessions: summary.focus.sessionsCompleted,
    totalSeconds: summary.focus.totalSeconds,
    bestDayLabel: summary.focus.bestDay?.label ?? null,
    thoughts: summary.brainDump.thoughtsCaptured,
    tasksCreated: summary.brainDump.tasksCreated,
    tasksCompleted: summary.brainDump.tasksCompleted,
    notesSaved: summary.brainDump.notesSaved,
    openTasks: summary.brainDump.openTaskCount,
    checkIns: summary.checkIn.total,
    sameEnergyLabel: sameEnergy && onlyEnergy ? energyDisplay(onlyEnergy) : null,
    highestWhen: summary.checkIn.highest?.when ?? null,
    highestLabel: summary.checkIn.highest ? energyDisplay(summary.checkIn.highest.energy) : null,
    notesCreated: summary.notes.available ? summary.notes.count : 0,
    notesKnown: summary.notes.available,
  }).sentence
}

function readOptionalText(
  body: Record<string, unknown>,
  key: string,
): { ok: true; value: string | null } | { ok: false; message: string } {
  if (!Object.hasOwn(body, key) || body[key] === null) return { ok: true, value: null }
  if (typeof body[key] !== 'string') return { ok: false, message: TEXT_INVALID }
  const text = body[key].trim()
  if (text.length === 0) return { ok: true, value: null }
  if (text.includes('\0')) return { ok: false, message: TEXT_INVALID }
  if ([...text].length > MAX_TEXT_LENGTH) return { ok: false, message: TEXT_TOO_LONG }
  return { ok: true, value: text }
}

function readTasks(body: Record<string, unknown>): { ok: true; value: string[] } | { ok: false; message: string } {
  if (!Object.hasOwn(body, 'focusTaskIds') || body.focusTaskIds === null) return { ok: true, value: [] }
  if (!Array.isArray(body.focusTaskIds) || body.focusTaskIds.length > MAX_FOCUS_TASKS) {
    return { ok: false, message: TASKS_INVALID }
  }
  const ids: string[] = []
  for (const entry of body.focusTaskIds) {
    if (typeof entry !== 'string' || !UUID_RE.test(entry)) return { ok: false, message: TASKS_INVALID }
    const id = entry.toLowerCase()
    if (ids.includes(id)) return { ok: false, message: TASKS_INVALID }
    ids.push(id)
  }
  return { ok: true, value: ids }
}

function zonedHourWeekday(iso: string, timeZone: string): { hour: number; weekday: number } | null {
  const ms = Date.parse(iso)
  if (Number.isNaN(ms)) return null
  const parts = zonedParts(ms, timeZone)
  if (!parts) return null
  return { hour: parts.hour, weekday: parts.weekday }
}

function byNewestBrain(left: BrainFact, right: BrainFact): number {
  if (left.createdAt !== right.createdAt) return left.createdAt < right.createdAt ? 1 : -1
  return left.id < right.id ? 1 : left.id > right.id ? -1 : 0
}

function byOldestCheckIn(left: CheckInFact, right: CheckInFact): number {
  if (left.createdAt !== right.createdAt) return left.createdAt < right.createdAt ? -1 : 1
  return left.id < right.id ? -1 : left.id > right.id ? 1 : 0
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
