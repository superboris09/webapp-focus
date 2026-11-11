import { listOwnedFocusHistory, type FocusSessionHistoryItem } from './focus-session'
import type { FocusSessionRepository } from './repository'

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
/** One visible slice. Longer totals are rejected rather than stored. */
export const MAX_SLICE_SECONDS = 24 * 60 * 60

export type ViewerSlice = {
  studentId: string
  documentId: string
  sliceId: string
  clientStartedAt: string
  seconds: number
}

export type HeartbeatWrite = {
  documentId: string
  sliceId: string
  clientStartedAt: string
  seconds: number
}

export type StudyDay = {
  date: string
  weekday: string
  viewerHours: number
  pomodoroWorkHours: number
}

export type StudyWeek = {
  weekStart: string
  timezone: string
  days: StudyDay[]
  yMax: number
  yStep: number
}

export type StudyWeekQuery = {
  week: string | null
  timeZone: string | null
}

export type HeartbeatResult =
  | { ok: true; status: 200; body: { id: string; seconds: number } }
  | { ok: false; status: 400; body: { error: 'invalid_body'; message: string } }

export type StudyWeekResult =
  | { status: 200; body: StudyWeek }
  | { status: 400; body: { error: 'invalid_query'; message: string } }

/**
 * Viewer slices for the notes chart. This is not a copy of focus sessions.
 * Focus-session rows stay in the planning store and are read when a week is built.
 */
export interface StudyTimeRepository {
  get(studentId: string, sliceId: string): Promise<ViewerSlice | null>
  save(slice: ViewerSlice): Promise<void>
  list(studentId: string): Promise<ViewerSlice[]>
}

export class MemoryStudyTimeRepository implements StudyTimeRepository {
  private readonly slices = new Map<string, ViewerSlice>()

  async get(studentId: string, sliceId: string): Promise<ViewerSlice | null> {
    const slice = this.slices.get(sliceKey(studentId, sliceId))
    return slice ? cloneSlice(slice) : null
  }

  async save(slice: ViewerSlice): Promise<void> {
    this.slices.set(sliceKey(slice.studentId, slice.sliceId), cloneSlice(slice))
  }

  async list(studentId: string): Promise<ViewerSlice[]> {
    const rows: ViewerSlice[] = []
    for (const slice of this.slices.values()) {
      if (slice.studentId === studentId) rows.push(cloneSlice(slice))
    }
    return rows
  }
}

const defaultRepository = new MemoryStudyTimeRepository()

export function parseHeartbeat(body: unknown): HeartbeatResult | { ok: true; value: HeartbeatWrite } {
  const record = asRecord(body)
  if (!record) return invalidHeartbeat('Heartbeat was not accepted.')
  const documentId = uuidField(record.documentId)
  const sliceId = uuidField(record.sliceId)
  const clientStartedAt = timestampField(record.clientStartedAt)
  const seconds = secondsField(record.seconds)
  if (!documentId || !sliceId || !clientStartedAt || seconds === null) {
    return invalidHeartbeat('Heartbeat was not accepted.')
  }
  return { ok: true, value: { documentId, sliceId, clientStartedAt, seconds } }
}

export function isHeartbeatWrite(result: HeartbeatResult | { ok: true; value: HeartbeatWrite }): result is { ok: true; value: HeartbeatWrite } {
  return result.ok === true && 'value' in result
}

/**
 * Upsert one slice. `seconds` is the running total for that slice id.
 * A later total that is smaller does not replace a larger one.
 * The first `clientStartedAt` and document id stay put.
 */
export async function applyHeartbeat(
  studentId: string,
  write: HeartbeatWrite,
  repository: StudyTimeRepository = defaultRepository,
): Promise<HeartbeatResult> {
  const existing = await repository.get(studentId, write.sliceId)
  if (existing && existing.documentId !== write.documentId) {
    return invalidHeartbeat('That study slice belongs to another note.')
  }
  const slice: ViewerSlice = {
    studentId,
    documentId: existing?.documentId ?? write.documentId,
    sliceId: write.sliceId,
    clientStartedAt: existing?.clientStartedAt ?? write.clientStartedAt,
    seconds: existing ? Math.max(existing.seconds, write.seconds) : write.seconds,
  }
  await repository.save(slice)
  return { ok: true, status: 200, body: { id: slice.sliceId, seconds: slice.seconds } }
}

export async function readStudyWeek(
  studentId: string,
  query: StudyWeekQuery,
  deps: {
    now?: Date
    repository?: StudyTimeRepository
    focusSessions?: FocusSessionRepository
    listFocusSessions?: (studentId: string, now: Date) => FocusSessionHistoryItem[]
  } = {},
): Promise<StudyWeekResult> {
  if (query.week !== null && query.week !== 'current') {
    return { status: 400, body: { error: 'invalid_query', message: 'week must be current.' } }
  }
  const timeZone = query.timeZone?.trim() ?? ''
  if (!isValidTimeZone(timeZone)) {
    return { status: 400, body: { error: 'invalid_query', message: 'That timezone is not recognized.' } }
  }
  const now = deps.now ?? new Date()
  const repository = deps.repository ?? defaultRepository
  const focusSessions = deps.focusSessions
  const listFocus =
    deps.listFocusSessions ??
    (focusSessions ? (id: string, at: Date) => listOwnedFocusHistory(focusSessions, id, at) : () => [])
  const slices = await repository.list(studentId)
  return {
    status: 200,
    body: buildStudyWeek({
      now,
      timeZone,
      slices,
      focusSessions: listFocus(studentId, now),
    }),
  }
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

/** Calendar week, Monday through Sunday, in `timeZone`. Hours are sums of whole seconds. */
export function buildStudyWeek(input: {
  now: Date
  timeZone: string
  slices: readonly ViewerSlice[]
  focusSessions: readonly FocusSessionHistoryItem[]
}): StudyWeek {
  const today = zonedParts(input.now, input.timeZone)
  const index = WEEKDAYS.indexOf(today.weekday as (typeof WEEKDAYS)[number])
  const mondayOffset = index < 0 ? 0 : -index
  const buckets = WEEKDAYS.map((weekday, offset) => ({
    date: addCalendarDays(today.year, today.month, today.day, mondayOffset + offset),
    weekday,
    viewerSeconds: 0,
    pomodoroSeconds: 0,
  }))
  const byDate = new Map(buckets.map((day) => [day.date, day]))

  for (const slice of input.slices) {
    const started = new Date(slice.clientStartedAt)
    if (Number.isNaN(started.getTime())) continue
    const bucket = byDate.get(dateKey(started, input.timeZone))
    if (!bucket) continue
    bucket.viewerSeconds += slice.seconds
  }

  for (const session of input.focusSessions) {
    if (session.mode !== 'work') continue
    const started = new Date(session.startedAt)
    if (Number.isNaN(started.getTime())) continue
    const bucket = byDate.get(dateKey(started, input.timeZone))
    if (!bucket) continue
    bucket.pomodoroSeconds += session.elapsedSeconds
  }

  return {
    weekStart: buckets[0]?.date ?? '',
    timezone: input.timeZone,
    yMax: 10,
    yStep: 2,
    days: buckets.map((day) => ({
      date: day.date,
      weekday: day.weekday,
      viewerHours: day.viewerSeconds / 3600,
      pomodoroWorkHours: day.pomodoroSeconds / 3600,
    })),
  }
}

function invalidHeartbeat(message: string): HeartbeatResult {
  return { ok: false, status: 400, body: { error: 'invalid_body', message } }
}

function uuidField(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const lower = value.toLowerCase()
  return UUID.test(lower) ? lower : null
}

function timestampField(value: unknown): string | null {
  if (typeof value !== 'string' || value.length === 0 || value.length > 40) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return date.toISOString()
}

function secondsField(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > MAX_SLICE_SECONDS) return null
  return value
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

function sliceKey(studentId: string, sliceId: string): string {
  return `${studentId}:${sliceId}`
}

function cloneSlice(slice: ViewerSlice): ViewerSlice {
  return {
    studentId: slice.studentId,
    documentId: slice.documentId,
    sliceId: slice.sliceId,
    clientStartedAt: slice.clientStartedAt,
    seconds: slice.seconds,
  }
}

function zonedParts(instant: Date, timeZone: string): { year: number; month: number; day: number; weekday: string } {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
  const parts = Object.fromEntries(fmt.formatToParts(instant).map((part) => [part.type, part.value]))
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    weekday: parts.weekday ?? 'Mon',
  }
}

function dateKey(instant: Date, timeZone: string): string {
  const parts = zonedParts(instant, timeZone)
  return addCalendarDays(parts.year, parts.month, parts.day, 0)
}

function addCalendarDays(year: number, month: number, day: number, delta: number): string {
  const utc = new Date(Date.UTC(year, month - 1, day + delta))
  const y = utc.getUTCFullYear()
  const m = String(utc.getUTCMonth() + 1).padStart(2, '0')
  const d = String(utc.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}
