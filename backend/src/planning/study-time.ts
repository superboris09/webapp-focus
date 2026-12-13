const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
/** One visible slice. Longer totals are rejected rather than stored. */
export const MAX_SLICE_SECONDS = 24 * 60 * 60

/** One accepted heartbeat may add at most two minutes to a slice. */
export const HEARTBEAT_STEP_SECONDS = 120
/** Viewer time credited in one calendar day, measured in Europe/Berlin. */
export const STUDY_DAY_CAP_SECONDS = 10 * 60 * 60
export const STUDY_CAP_TIME_ZONE = 'Europe/Berlin'

export type ViewerSlice = {
  studentId: string
  documentId: string
  sliceId: string
  createdAt: string
  updatedAt: string
  seconds: number
}

export type HeartbeatWrite = {
  documentId: string
  sliceId: string
  seconds: number
}

export type StudyDay = {
  date: string
  weekday: string
  viewerHours: number
  lastWeekViewerHours: number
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
 * Viewer slices for the notes chart. Focus-session rows stay in the planning
 * store and are not part of this week.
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
  const seconds = secondsField(record.seconds)
  if (!documentId || !sliceId || seconds === null) {
    return invalidHeartbeat('Heartbeat was not accepted.')
  }
  return { ok: true, value: { documentId, sliceId, seconds } }
}

export function isHeartbeatWrite(result: HeartbeatResult | { ok: true; value: HeartbeatWrite }): result is { ok: true; value: HeartbeatWrite } {
  return result.ok === true && 'value' in result
}

/**
 * Upsert one slice. `seconds` is the running total for that slice id.
 * A later total that is smaller does not replace a larger one.
 * One request can add at most 120 seconds, and a Berlin calendar day
 * cannot go above 10 hours. `clientStartedAt` is not read.
 */
export async function applyHeartbeat(
  studentId: string,
  write: HeartbeatWrite,
  repository: StudyTimeRepository = defaultRepository,
  now = new Date(),
): Promise<HeartbeatResult> {
  const existing = await repository.get(studentId, write.sliceId)
  if (existing && existing.documentId !== write.documentId) {
    return invalidHeartbeat('That study slice belongs to another note.')
  }
  const previous = existing?.seconds ?? 0
  let seconds = Math.max(previous, write.seconds)
  if (seconds - previous > HEARTBEAT_STEP_SECONDS) seconds = previous + HEARTBEAT_STEP_SECONDS
  const createdAt = existing?.createdAt ?? now.toISOString()
  const slices = await repository.list(studentId)
  seconds = clampToDay(seconds, previous, createdAt, slices, write.sliceId)
  const slice: ViewerSlice = {
    studentId,
    documentId: existing?.documentId ?? write.documentId,
    sliceId: write.sliceId,
    createdAt,
    updatedAt: now.toISOString(),
    seconds,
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
  const slices = await repository.list(studentId)
  return {
    status: 200,
    body: buildStudyWeek({
      now,
      timeZone,
      slices,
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
}): StudyWeek {
  const today = zonedParts(input.now, input.timeZone)
  const index = WEEKDAYS.indexOf(today.weekday as (typeof WEEKDAYS)[number])
  const mondayOffset = index < 0 ? 0 : -index
  const buckets = WEEKDAYS.map((weekday, offset) => ({
    date: addCalendarDays(today.year, today.month, today.day, mondayOffset + offset),
    weekday,
    viewerSeconds: 0,
    lastWeekSeconds: 0,
  }))
  const byDate = new Map(buckets.map((day) => [day.date, day]))
  const lastWeek = new Map(buckets.map((day) => [previousWeekDate(day.date), day]))

  for (const slice of input.slices) {
    const started = new Date(slice.createdAt)
    if (Number.isNaN(started.getTime())) continue
    const date = dateKey(started, input.timeZone)
    const current = byDate.get(date)
    if (current) current.viewerSeconds += slice.seconds
    const previous = lastWeek.get(date)
    if (previous) previous.lastWeekSeconds += slice.seconds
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
      lastWeekViewerHours: day.lastWeekSeconds / 3600,
    })),
  }
}

function clampToDay(
  seconds: number,
  previous: number,
  createdAt: string,
  slices: readonly ViewerSlice[],
  sliceId: string,
): number {
  const started = new Date(createdAt)
  if (Number.isNaN(started.getTime())) return previous
  const day = dateKey(started, STUDY_CAP_TIME_ZONE)
  let others = 0
  for (const slice of slices) {
    if (slice.sliceId === sliceId) continue
    const when = new Date(slice.createdAt)
    if (Number.isNaN(when.getTime())) continue
    if (dateKey(when, STUDY_CAP_TIME_ZONE) !== day) continue
    others += slice.seconds
  }
  const room = STUDY_DAY_CAP_SECONDS - others - previous
  if (room <= 0) return previous
  if (seconds - previous > room) return previous + room
  return seconds
}

function previousWeekDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-').map((part) => Number(part))
  return addCalendarDays(year ?? 0, month ?? 1, day ?? 1, -7)
}

function invalidHeartbeat(message: string): HeartbeatResult {
  return { ok: false, status: 400, body: { error: 'invalid_body', message } }
}

function uuidField(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const lower = value.toLowerCase()
  return UUID.test(lower) ? lower : null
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
    createdAt: slice.createdAt,
    updatedAt: slice.updatedAt,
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
