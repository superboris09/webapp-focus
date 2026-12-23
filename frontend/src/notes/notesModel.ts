/**
 * Notes types and pure helpers. The UI and `notesClient` both sit on the
 * JSON shapes in spec §11, including the verb and heartbeat amendments.
 * Storage (SQLite vs Postgres) does not appear here.
 */

import { formatDateTime } from '../i18n/format'
import { t } from '../i18n/translate'

export const MAX_FILE_BYTES = 25 * 1024 * 1024
export const MAX_FILES_PER_UPLOAD = 20
export const TOPIC_NAME_MAX = 80
export const SCROLL_END_EPSILON = 0.02
export const PROGRESS_DEBOUNCE_MS = 400
export const HEARTBEAT_INTERVAL_MS = 15_000
export const IDLE_LIMIT_MS = 2 * 60 * 1000
export const CHART_Y_MAX = 10
export const CHART_Y_STEP = 2
export const CHART_Y_TICKS = [0, 2, 4, 6, 8, 10] as const
export const FALLBACK_TIMEZONE = 'Europe/Berlin'
export const SIDEBAR_STORAGE_KEY = 'focus-notes-sidebar'
export const DISCORD_COPIED = 'Link copied — paste it in Discord.'

export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const
export type Weekday = (typeof WEEKDAYS)[number]

export const ACCEPTED_EXTENSIONS = [
  'pdf',
  'png',
  'jpg',
  'jpeg',
  'gif',
  'webp',
  'avif',
  'svg',
  'txt',
  'md',
  'docx',
  'xlsx',
  'pptx',
  'doc',
  'xls',
  'ppt',
  'odt',
  'ods',
  'odp',
  'pages',
  'numbers',
  'key',
] as const

const ACCEPTED = new Set<string>(ACCEPTED_EXTENSIONS)
const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'svg'])

const WEEKDAY_ALIASES: Record<string, Weekday> = {
  mon: 'Mon',
  monday: 'Mon',
  tue: 'Tue',
  tues: 'Tue',
  tuesday: 'Tue',
  wed: 'Wed',
  wednesday: 'Wed',
  thu: 'Thu',
  thur: 'Thu',
  thurs: 'Thu',
  thursday: 'Thu',
  fri: 'Fri',
  friday: 'Fri',
  sat: 'Sat',
  saturday: 'Sat',
  sun: 'Sun',
  sunday: 'Sun',
}

export type DocumentStatus = 'processing' | 'ready' | 'preview_failed'
export type PreviewSource = 'pdf' | 'libreoffice' | 'iwork_embedded' | 'image' | 'text' | 'none'
export type UploadErrorCode =
  | 'unsupported_type'
  | 'too_large'
  | 'quota_exceeded'
  | 'too_many_files'
  | 'image_too_large'
export type ViewerKind = 'pdf' | 'image' | 'text' | 'markdown' | 'unavailable'
export type TopicFilter = 'all' | 'uncategorized' | string
export type SidebarState = 'open' | 'collapsed'

export type ReadingProgress = {
  percent: number
  maxPercent: number
  page: number | null
  pageCount: number | null
  scrollRatio: number | null
}

export type NoteDocument = {
  id: string
  topicId: string | null
  moduleId?: string | null
  taskId?: string | null
  name: string
  ext: string
  mime: string
  sizeBytes: number
  status: DocumentStatus
  pageCount: number | null
  thumbAvailable: boolean
  previewPdfAvailable: boolean
  previewSource: PreviewSource | null
  progress: ReadingProgress | null
  createdAt: string
  updatedAt: string
}

export type NoteTopic = {
  id: string
  name: string
  sortOrder: number
  documentCount: number
  moduleId?: string | null
  taskId?: string | null
}

export type UploadFileError = {
  name: string
  error: UploadErrorCode | string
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

export type ShareLink = {
  url: string
  expiresAt: string
}

/** Public `GET /api/share/n/:token` body. The document is always nested. */
export type SharedNote = {
  document: {
    name: string
    ext: string
    mime: string
    status: DocumentStatus
    previewPdfAvailable: boolean
    thumbAvailable: boolean
  }
  expiresAt: string
}

export type ProgressWrite = {
  page: number | null
  pageCount: number | null
  scrollRatio: number | null
}

export type HeartbeatWrite = {
  documentId: string
  sliceId: string
  seconds: number
}

export type WeekPoint = {
  date: string
  weekday: Weekday
  hours: number
  plotHours: number
  clipped: boolean
}

export type UploadCandidate = {
  name: string
  size: number
}

export function extensionOf(name: string): string {
  const base = name.split(/[/\\]/).pop() ?? name
  const dot = base.lastIndexOf('.')
  if (dot <= 0 || dot === base.length - 1) return ''
  return base.slice(dot + 1).toLowerCase()
}

export function isAcceptedExtension(ext: string): boolean {
  return ACCEPTED.has(ext.toLowerCase())
}

export function acceptAttribute(): string {
  return ACCEPTED_EXTENSIONS.map((ext) => `.${ext}`).join(',')
}

export function uploadErrorMessage(code: string): string {
  switch (code) {
    case 'unsupported_type':
      return t('notes.unsupportedType')
    case 'too_large':
      return t('notes.tooLarge')
    case 'quota_exceeded':
      return t('notes.quotaExceeded')
    case 'too_many_files':
      return t('notes.tooManyFiles')
    case 'image_too_large':
      return t('notes.imageTooLarge')
    default:
      return t('notes.notUploaded')
  }
}

export function partitionUpload<T extends UploadCandidate>(files: readonly T[]): {
  accepted: T[]
  rejected: UploadFileError[]
} {
  const accepted: T[] = []
  const rejected: UploadFileError[] = []
  files.forEach((file, index) => {
    if (index >= MAX_FILES_PER_UPLOAD) {
      rejected.push({ name: file.name, error: 'too_many_files' })
      return
    }
    if (!isAcceptedExtension(extensionOf(file.name))) {
      rejected.push({ name: file.name, error: 'unsupported_type' })
      return
    }
    if (!Number.isFinite(file.size) || file.size > MAX_FILE_BYTES) {
      rejected.push({ name: file.name, error: 'too_large' })
      return
    }
    accepted.push(file)
  })
  return { accepted, rejected }
}

export function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(100, Math.max(0, Math.round(value)))
}

/** Paged docs: page 1 of N is at least round(100/N); 100 only on the last page. */
export function pagedPercent(maxPageReached: number, pageCount: number): number {
  if (!Number.isFinite(pageCount) || pageCount <= 0) return 0
  if (!Number.isFinite(maxPageReached) || maxPageReached <= 0) return 0
  const page = Math.min(pageCount, Math.floor(maxPageReached))
  if (page >= pageCount) return 100
  const percent = Math.round((100 * page) / pageCount)
  const opened = Math.round(100 / pageCount)
  return Math.max(percent, opened)
}

export function scrollPercent(scrollRatio: number, epsilon = SCROLL_END_EPSILON): number {
  if (!Number.isFinite(scrollRatio) || scrollRatio <= 0) return 0
  if (scrollRatio >= 1 - epsilon) return 100
  return clampPercent(100 * Math.min(1, scrollRatio))
}

export function imagePercent(loaded: boolean): number {
  return loaded ? 100 : 0
}

export function highWaterPercent(current: number, next: number): number {
  return Math.max(clampPercent(current), clampPercent(next))
}

export function cardPercent(progress: { percent?: number; maxPercent?: number } | null | undefined): number {
  if (!progress) return 0
  if (typeof progress.maxPercent === 'number') return clampPercent(progress.maxPercent)
  if (typeof progress.percent === 'number') return clampPercent(progress.percent)
  return 0
}

export function pagedProgressWrite(page: number, pageCount: number): ProgressWrite {
  return { page, pageCount, scrollRatio: null }
}

export function textProgressWrite(scrollRatio: number): ProgressWrite {
  const ratio = Number.isFinite(scrollRatio) ? Math.min(1, Math.max(0, scrollRatio)) : 0
  return { page: null, pageCount: null, scrollRatio: ratio }
}

/** An opened image is fully read. Page 1 of 1 matches the paged rule. */
export function imageProgressWrite(): ProgressWrite {
  return { page: 1, pageCount: 1, scrollRatio: null }
}

export function viewerKind(doc: {
  ext: string
  previewPdfAvailable: boolean
  status?: DocumentStatus
}): ViewerKind {
  const ext = doc.ext.toLowerCase()
  if (IMAGE_EXTENSIONS.has(ext)) return 'image'
  if (ext === 'md') return 'markdown'
  if (ext === 'txt') return 'text'
  if (ext === 'pdf' || doc.previewPdfAvailable) return 'pdf'
  return 'unavailable'
}

/** Native PDF, images, and text stream the original. Converted docs stream the preview PDF. */
export function streamKind(doc: { ext: string; previewPdfAvailable: boolean }): 'original' | 'preview' {
  const ext = doc.ext.toLowerCase()
  if (ext === 'pdf' || IMAGE_EXTENSIONS.has(ext) || ext === 'txt' || ext === 'md') return 'original'
  if (doc.previewPdfAvailable) return 'preview'
  return 'original'
}

export function topicNameError(name: string): string | null {
  const trimmed = name.trim()
  if (trimmed.length === 0) return t('notes.topicName')
  if (trimmed.length > TOPIC_NAME_MAX) return t('notes.topicNameLength')
  return null
}

export function normalizeWeekday(value: string): Weekday | null {
  return WEEKDAY_ALIASES[value.trim().toLowerCase()] ?? null
}

export function browserTimeZone(): string {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
    if (typeof zone === 'string' && zone.trim().length > 0) return zone.trim()
  } catch {
    /* use the fallback below */
  }
  return FALLBACK_TIMEZONE
}

export function timeZoneOrFallback(value: string | null | undefined): string {
  if (typeof value !== 'string') return FALLBACK_TIMEZONE
  const trimmed = value.trim()
  if (trimmed.length === 0) return FALLBACK_TIMEZONE
  try {
    Intl.DateTimeFormat(undefined, { timeZone: trimmed })
    return trimmed
  } catch {
    return FALLBACK_TIMEZONE
  }
}

export function studyWeekPath(timeZone: string, week = 'current'): string {
  const params = new URLSearchParams({ week, tz: timeZoneOrFallback(timeZone) })
  return `/api/notes/study-week?${params.toString()}`
}

export function mapWeekSeries(
  days: readonly { date?: string; weekday: string; hours: number }[],
  yMax = CHART_Y_MAX,
): WeekPoint[] {
  const byDay = new Map<Weekday, { date: string; hours: number }>()
  for (const day of days) {
    const weekday = normalizeWeekday(day.weekday)
    if (!weekday) continue
    const hours = Number.isFinite(day.hours) ? Math.max(0, day.hours) : 0
    byDay.set(weekday, { date: day.date ?? '', hours })
  }
  return WEEKDAYS.map((weekday) => {
    const found = byDay.get(weekday)
    const hours = found?.hours ?? 0
    const clipped = hours > yMax
    return {
      date: found?.date ?? '',
      weekday,
      hours,
      plotHours: clipped ? yMax : hours,
      clipped,
    }
  })
}

export function seriesFromStudyWeek(
  week: StudyWeek,
  key: 'viewerHours' | 'lastWeekViewerHours' = 'viewerHours',
): WeekPoint[] {
  return mapWeekSeries(
    week.days.map((day) => ({
      date: day.date,
      weekday: day.weekday,
      hours: day[key],
    })),
    CHART_Y_MAX,
  )
}

export function weekHasStudy(points: readonly WeekPoint[]): boolean {
  return points.some((point) => point.hours > 0)
}

export function emptyWeekPoints(now = new Date(), timeZone = browserTimeZone()): WeekPoint[] {
  const today = zonedParts(now, timeZoneOrFallback(timeZone))
  const index = WEEKDAYS.indexOf(today.weekday)
  const mondayOffset = index < 0 ? 0 : -index
  return WEEKDAYS.map((weekday, offset) => ({
    date: addCalendarDays(today.year, today.month, today.day, mondayOffset + offset),
    weekday,
    hours: 0,
    plotHours: 0,
    clipped: false,
  }))
}

export function whatsAppShareUrl(url: string, name?: string): string {
  const text = name && name.trim().length > 0 ? `${name.trim()} ${url}` : url
  return `https://wa.me/?text=${encodeURIComponent(text)}`
}

export function gmailShareUrl(url: string, name?: string): string {
  const subject = name && name.trim().length > 0 ? name.trim() : t('notes.sharedNote')
  const params = new URLSearchParams({
    view: 'cm',
    fs: '1',
    su: subject,
    body: url,
  })
  return `https://mail.google.com/mail/?${params.toString()}`
}

export function telegramShareUrl(url: string, name?: string): string {
  const params = new URLSearchParams({ url })
  if (name && name.trim().length > 0) params.set('text', name.trim())
  return `https://t.me/share/url?${params.toString()}`
}

/** Show the server's expiry. Never invent a 7-day phrase. */
export function shareExpiryLabel(expiresAt: string, locale?: string, timeZone?: string): string | null {
  const date = new Date(expiresAt)
  if (Number.isNaN(date.getTime())) return null
  const formatted = locale
    ? new Intl.DateTimeFormat(locale, {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone,
      }).format(date)
    : formatDateTime(date, { dateStyle: 'medium', timeStyle: 'short', ...(timeZone ? { timeZone } : {}) })
  return t('notes.expires', { when: formatted })
}

export function sidebarStateFromStored(value: string | null): SidebarState {
  return value === 'collapsed' ? 'collapsed' : 'open'
}

export function sliceSeconds(startedMs: number, now: number): number {
  if (!Number.isFinite(startedMs) || !Number.isFinite(now) || now <= startedMs) return 0
  return Math.floor((now - startedMs) / 1000)
}

/**
 * Seconds to store for this slice. Idle time is not credited: once two
 * minutes pass without input, the total stops at the last input.
 * A hide uses `now` as the hide instant, so visible time up to that instant
 * still counts when the reader had not gone idle.
 */
export function creditedSeconds(startedMs: number, lastInputMs: number, now: number): number {
  const idle = now - lastInputMs >= IDLE_LIMIT_MS
  return sliceSeconds(startedMs, idle ? lastInputMs : now)
}

export function studyRecordingActive(visible: boolean, lastInputMs: number, now: number): boolean {
  if (!visible) return false
  return now - lastInputMs < IDLE_LIMIT_MS
}

export type SelectMode = 'replace' | 'toggle' | 'range'

export function updateSelection(
  orderedIds: readonly string[],
  selected: readonly string[],
  anchorId: string | null,
  id: string,
  mode: SelectMode,
): { selected: string[]; anchorId: string } {
  if (!orderedIds.includes(id)) {
    return { selected: [...selected], anchorId: anchorId && orderedIds.includes(anchorId) ? anchorId : id }
  }
  if (mode === 'toggle') {
    const next = selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id]
    return { selected: next, anchorId: id }
  }
  if (mode === 'range') {
    const anchor = anchorId && orderedIds.includes(anchorId) ? anchorId : id
    const start = orderedIds.indexOf(anchor)
    const end = orderedIds.indexOf(id)
    const [from, to] = start < end ? [start, end] : [end, start]
    return { selected: orderedIds.slice(from, to + 1), anchorId: anchor }
  }
  return { selected: [id], anchorId: id }
}

export function deleteNotesCopy(count: number): { title: string; body: string; confirm: string } {
  return {
    title: t('notes.deleteNotesTitle', { count }),
    body: t('notes.deleteNotesBody', { count }),
    confirm: t('notes.deleteNotesConfirm', { count }),
  }
}

export function deleteTopicCopy(name: string): { title: string; body: string } {
  return {
    title: t('notes.deleteTopicTitle', { name }),
    body: t('notes.deleteTopicBody'),
  }
}

export function weekdayLabel(weekday: Weekday): string {
  switch (weekday) {
    case 'Mon':
      return t('notes.weekdayMon')
    case 'Tue':
      return t('notes.weekdayTue')
    case 'Wed':
      return t('notes.weekdayWed')
    case 'Thu':
      return t('notes.weekdayThu')
    case 'Fri':
      return t('notes.weekdayFri')
    case 'Sat':
      return t('notes.weekdaySat')
    case 'Sun':
      return t('notes.weekdaySun')
  }
}

function zonedParts(now: Date, timeZone: string): { year: number; month: number; day: number; weekday: Weekday } {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
  const parts = Object.fromEntries(fmt.formatToParts(now).map((part) => [part.type, part.value]))
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    weekday: normalizeWeekday(parts.weekday ?? '') ?? 'Mon',
  }
}

function addCalendarDays(year: number, month: number, day: number, delta: number): string {
  const utc = new Date(Date.UTC(year, month - 1, day + delta))
  const y = utc.getUTCFullYear()
  const m = String(utc.getUTCMonth() + 1).padStart(2, '0')
  const d = String(utc.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}
