/**
 * Performance aggregation.
 *
 * Pure functions: UTC timestamps become calendar days in the student's timezone,
 * pause timers are ignored, deleted notes drop out, and a missing denominator
 * yields 0 rather than NaN. Nothing here reads the database.
 */

export type FocusFact = {
  id: string
  mode: 'work' | 'pause'
  durationSeconds: number
  startedAt: string
  status: 'running' | 'stopped'
  elapsedSeconds: number | null
  studentId: string | null
}

export type NoteFact = {
  id: string
  name: string
  topicId: string | null
  topicName: string | null
  maxPercent: number
  deleted: boolean
}

export type SliceFact = {
  documentId: string
  seconds: number
  createdAt: string
}

export type CheckInFact = {
  id: string
  createdAt: string
  energy: string
  mood: string | null
}

export type PerformanceFacts = {
  sessions: readonly FocusFact[]
  notes: readonly NoteFact[]
  slices: readonly SliceFact[]
  checkIns: readonly CheckInFact[]
}

export type DailyPerformance = {
  date: string
  pomodoroMinutes: number
  pomodoroFinished: number
  pomodoroEndedEarly: number
  notesMinutes: number
  checkIns: number
}

export type NoteProgress = {
  id: string
  name: string
  topicId: string | null
  topicName: string | null
  maxPercent: number
  status: 'done' | 'in_progress' | 'not_started'
}

export type PerformanceSnapshot = {
  generatedAt: string
  timeZone: string
  today: string
  daily: DailyPerformance[]
  notes: NoteProgress[]
  checkIns: Array<{ id: string; date: string; energy: string; mood: string | null }>
  totals: {
    pomodoroMinutes: number
    pomodoroFinished: number
    pomodoroEndedEarly: number
    notesMinutes: number
    notesDone: number
    notesInProgress: number
    notesNotStarted: number
    checkIns: number
    notesReadPercent: number
  }
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

/** Share of `whole` that `part` covers, as 0..100. A missing or zero whole is 0. */
export function percentOf(part: number, whole: number): number {
  if (!Number.isFinite(part) || !Number.isFinite(whole) || whole <= 0) return 0
  if (part <= 0) return 0
  return Math.min(100, Math.round((part / whole) * 100))
}

export function isValidTimeZone(timeZone: string): boolean {
  if (timeZone.length === 0 || timeZone.length > 100) return false
  try {
    Intl.DateTimeFormat('en-US', { timeZone })
    return true
  } catch {
    return false
  }
}

/** Calendar day of an ISO timestamp in `timeZone`. Invalid input is null. */
export function dateInTimeZone(iso: string, timeZone: string): string | null {
  const ms = Date.parse(iso)
  if (!Number.isFinite(ms) || !isValidTimeZone(timeZone)) return null
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(ms))
  const year = parts.find((part) => part.type === 'year')?.value
  const month = parts.find((part) => part.type === 'month')?.value
  const day = parts.find((part) => part.type === 'day')?.value
  if (!year || !month || !day) return null
  const date = `${year}-${month}-${day}`
  return ISO_DATE.test(date) ? date : null
}

export function todayInTimeZone(now: Date, timeZone: string): string {
  return dateInTimeZone(now.toISOString(), timeZone) ?? now.toISOString().slice(0, 10)
}

function clampPercent(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0
  if (value >= 100) return 100
  return Math.round(value)
}

function noteStatus(maxPercent: number): NoteProgress['status'] {
  if (maxPercent >= 100) return 'done'
  if (maxPercent > 0) return 'in_progress'
  return 'not_started'
}

function elapsedWorkSeconds(session: FocusFact, now: Date): number {
  if (session.mode !== 'work') return 0
  if (session.status === 'stopped') {
    const elapsed = session.elapsedSeconds ?? 0
    return Number.isFinite(elapsed) && elapsed > 0 ? elapsed : 0
  }
  const started = Date.parse(session.startedAt)
  if (!Number.isFinite(started)) return 0
  const raw = Math.max(0, Math.round((now.getTime() - started) / 1000))
  const cap = Number.isFinite(session.durationSeconds) && session.durationSeconds > 0 ? session.durationSeconds : raw
  return Math.min(raw, cap)
}

function finishedWork(session: FocusFact, elapsed: number): boolean {
  if (session.status !== 'stopped') return false
  return elapsed >= session.durationSeconds && session.durationSeconds > 0
}

function emptyDay(date: string): DailyPerformance {
  return {
    date,
    pomodoroMinutes: 0,
    pomodoroFinished: 0,
    pomodoroEndedEarly: 0,
    notesMinutes: 0,
    checkIns: 0,
  }
}

function dayOf(map: Map<string, DailyPerformance>, date: string): DailyPerformance {
  const existing = map.get(date)
  if (existing) return existing
  const created = emptyDay(date)
  map.set(date, created)
  return created
}

/**
 * Roll one student's facts into daily totals.
 * Sessions, notes, slices, and check-ins that do not belong to `studentId`
 * must already have been left out by the reader. Pause timers never count.
 * Soft-deleted notes and slices that point at them are ignored.
 */
export function aggregatePerformance(
  facts: PerformanceFacts,
  input: { studentId: string; timeZone: string; now: Date },
): PerformanceSnapshot {
  const timeZone = isValidTimeZone(input.timeZone) ? input.timeZone : 'UTC'
  const today = todayInTimeZone(input.now, timeZone)
  const days = new Map<string, DailyPerformance>()

  for (const session of facts.sessions) {
    if (session.studentId !== input.studentId) continue
    if (session.mode !== 'work') continue
    const date = dateInTimeZone(session.startedAt, timeZone)
    if (!date) continue
    const elapsed = elapsedWorkSeconds(session, input.now)
    if (elapsed <= 0 && session.status === 'running') continue
    const row = dayOf(days, date)
    row.pomodoroMinutes += elapsed / 60
    if (finishedWork(session, elapsed)) row.pomodoroFinished += 1
    else row.pomodoroEndedEarly += 1
  }

  const liveNotes = facts.notes.filter((note) => !note.deleted)
  const liveIds = new Set(liveNotes.map((note) => note.id))

  for (const slice of facts.slices) {
    if (!liveIds.has(slice.documentId)) continue
    if (!Number.isFinite(slice.seconds) || slice.seconds <= 0) continue
    const date = dateInTimeZone(slice.createdAt, timeZone)
    if (!date) continue
    dayOf(days, date).notesMinutes += slice.seconds / 60
  }

  const checkIns: PerformanceSnapshot['checkIns'] = []
  for (const item of facts.checkIns) {
    const date = dateInTimeZone(item.createdAt, timeZone)
    if (!date) continue
    dayOf(days, date).checkIns += 1
    checkIns.push({ id: item.id, date, energy: item.energy, mood: item.mood })
  }

  const notes: NoteProgress[] = liveNotes.map((note) => {
    const maxPercent = clampPercent(note.maxPercent)
    return {
      id: note.id,
      name: note.name,
      topicId: note.topicId,
      topicName: note.topicName,
      maxPercent,
      status: noteStatus(maxPercent),
    }
  })

  const daily = [...days.values()].sort((left, right) => (left.date < right.date ? -1 : left.date > right.date ? 1 : 0))
  const totals = {
    pomodoroMinutes: 0,
    pomodoroFinished: 0,
    pomodoroEndedEarly: 0,
    notesMinutes: 0,
    notesDone: 0,
    notesInProgress: 0,
    notesNotStarted: 0,
    checkIns: checkIns.length,
    notesReadPercent: 0,
  }
  for (const row of daily) {
    totals.pomodoroMinutes += row.pomodoroMinutes
    totals.pomodoroFinished += row.pomodoroFinished
    totals.pomodoroEndedEarly += row.pomodoroEndedEarly
    totals.notesMinutes += row.notesMinutes
  }
  let percentSum = 0
  for (const note of notes) {
    percentSum += note.maxPercent
    if (note.status === 'done') totals.notesDone += 1
    else if (note.status === 'in_progress') totals.notesInProgress += 1
    else totals.notesNotStarted += 1
  }
  totals.notesReadPercent = percentOf(percentSum, notes.length * 100)

  return {
    generatedAt: input.now.toISOString(),
    timeZone,
    today,
    daily,
    notes,
    checkIns,
    totals,
  }
}
