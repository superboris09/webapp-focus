/**
 * Notes domain types and the limits the frontend contract already assumes.
 * Metadata persistence is a repository interface. This slice does not choose
 * SQLite or Postgres. File bytes are a separate disk layout.
 */

export const EXTENSIONS = [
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

export type Extension = (typeof EXTENSIONS)[number]

export type DocumentStatus = 'processing' | 'ready' | 'preview_failed'

/** How a ready preview was produced. `none` means the preview did not succeed. */
export type PreviewSource = 'pdf' | 'libreoffice' | 'iwork_embedded' | 'image' | 'text' | 'none'

export type FileFamily = 'pdf' | 'image' | 'text' | 'office' | 'iwork'

export const MAX_FILE_BYTES = 25 * 1024 * 1024
export const MAX_FILES_PER_REQUEST = 20
export const QUOTA_BYTES = 1024 * 1024 * 1024
export const MAX_DISPLAY_NAME_CHARS = 255
export const TOPIC_NAME_MAX = 80
export const MAX_BULK_DELETE = 100
export const SHARE_TTL_MS = 7 * 24 * 60 * 60 * 1000
export const MAX_SHARE_DAYS = 7
export const SCROLL_END_EPSILON = 0.02
export const THUMB_NAME = 'thumb.png'
export const PREVIEW_PDF_NAME = 'preview.pdf'
export const THUMB_MAX_SIDE = 480

const EXTENSION_SET = new Set<string>(EXTENSIONS)

const ZIP_MAGIC_EXTENSIONS = new Set<Extension>([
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
])

const OLE_EXTENSIONS = new Set<Extension>(['doc', 'xls', 'ppt'])

const FAMILIES: Record<Extension, FileFamily> = {
  pdf: 'pdf',
  png: 'image',
  jpg: 'image',
  jpeg: 'image',
  gif: 'image',
  webp: 'image',
  avif: 'image',
  svg: 'image',
  txt: 'text',
  md: 'text',
  docx: 'office',
  xlsx: 'office',
  pptx: 'office',
  doc: 'office',
  xls: 'office',
  ppt: 'office',
  odt: 'office',
  ods: 'office',
  odp: 'office',
  pages: 'iwork',
  numbers: 'iwork',
  key: 'iwork',
}

const MIME: Record<Extension, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  svg: 'image/svg+xml',
  txt: 'text/plain',
  md: 'text/markdown',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  doc: 'application/msword',
  xls: 'application/vnd.ms-excel',
  ppt: 'application/vnd.ms-powerpoint',
  odt: 'application/vnd.oasis.opendocument.text',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
  odp: 'application/vnd.oasis.opendocument.presentation',
  pages: 'application/vnd.apple.pages',
  numbers: 'application/vnd.apple.numbers',
  key: 'application/vnd.apple.keynote',
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

export function isExtension(value: string): value is Extension {
  return EXTENSION_SET.has(value)
}

export function familyOf(ext: Extension): FileFamily {
  return FAMILIES[ext]
}

export function mimeOf(ext: Extension): string {
  return MIME[ext]
}

export function allowsZipMagic(ext: Extension): boolean {
  return ZIP_MAGIC_EXTENSIONS.has(ext)
}

export function allowsOleMagic(ext: Extension): boolean {
  return OLE_EXTENSIONS.has(ext)
}

export function originalStoredName(ext: Extension): string {
  return `original.${ext}`
}

export function isUuid(value: string): boolean {
  return UUID_RE.test(value)
}

export function assertUuid(value: string, label: string): string {
  const lower = value.toLowerCase()
  if (!UUID_RE.test(lower)) {
    throw new PathSafetyError(`${label} must be a server-generated uuid`)
  }
  return lower
}

export class PathSafetyError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'PathSafetyError'
  }
}

export type NoteDocument = {
  id: string
  studentId: string
  topicId: string | null
  /** Optional timetable module. A topic link is used when both of these are empty. */
  moduleId?: string | null
  taskId?: string | null
  originalName: string
  storedName: string
  ext: Extension
  mime: string
  sizeBytes: number
  checksumSha256: string
  status: DocumentStatus
  pageCount: number | null
  thumbAvailable: boolean
  previewPdfAvailable: boolean
  previewSource: PreviewSource | null
  createdAt: string
  updatedAt: string
  deletedAt: string | null
}

export type DocumentPatch = {
  status: DocumentStatus
  pageCount: number | null
  thumbAvailable: boolean
  previewPdfAvailable: boolean
  previewSource: PreviewSource | null
  updatedAt: string
}

export type DocumentProgressView = {
  percent: number
  maxPercent: number
  page: number | null
  pageCount: number | null
  scrollRatio: number | null
}

export type DocumentView = {
  id: string
  topicId: string | null
  moduleId: string | null
  taskId: string | null
  name: string
  ext: Extension
  mime: string
  sizeBytes: number
  status: DocumentStatus
  pageCount: number | null
  thumbAvailable: boolean
  previewPdfAvailable: boolean
  previewSource: PreviewSource | null
  progress: DocumentProgressView
  createdAt: string
  updatedAt: string
}

export type UploadFileErrorCode =
  | 'unsupported_type'
  | 'too_large'
  | 'quota_exceeded'
  | 'too_many_files'
  | 'image_too_large'

export type UploadFileError = {
  name: string
  error: UploadFileErrorCode
}

export const EMPTY_PROGRESS: DocumentProgressView = {
  percent: 0,
  maxPercent: 0,
  page: null,
  pageCount: null,
  scrollRatio: null,
}

export type NoteTopic = {
  id: string
  studentId: string
  name: string
  sortOrder: number
  createdAt: string
  updatedAt: string
  moduleId?: string | null
  taskId?: string | null
}

export type TopicView = {
  id: string
  name: string
  sortOrder: number
  documentCount: number
  moduleId: string | null
  taskId: string | null
}

export type StoredProgress = {
  studentId: string
  documentId: string
  percent: number
  maxPercent: number
  page: number | null
  pageCount: number | null
  scrollRatio: number | null
}

export type ShareRecord = {
  tokenHash: string
  studentId: string
  documentId: string
  expiresAt: string
  createdAt: string
  revokedAt: string | null
}

export type SharedNoteView = {
  document: {
    name: string
    ext: Extension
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

export type DocumentFilter = { kind: 'all' } | { kind: 'uncategorized' } | { kind: 'topic'; id: string }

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

export function readingPercent(write: ProgressWrite): number {
  if (typeof write.page === 'number' && typeof write.pageCount === 'number') {
    return pagedPercent(write.page, write.pageCount)
  }
  if (typeof write.scrollRatio === 'number') return scrollPercent(write.scrollRatio)
  return 0
}

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(100, Math.max(0, Math.round(value)))
}

export function cleanTopicName(name: string): { ok: true; value: string } | { ok: false; message: string } {
  const trimmed = name.trim()
  if (trimmed.length === 0 || /[\u0000-\u001f\u007f]/.test(trimmed)) {
    return { ok: false, message: 'Enter a topic name.' }
  }
  if ([...trimmed].length > TOPIC_NAME_MAX) {
    return { ok: false, message: 'Keep the topic name under 80 characters.' }
  }
  return { ok: true, value: trimmed }
}

export function cleanNoteName(name: string): { ok: true; value: string } | { ok: false; message: string } {
  const trimmed = name.replace(/[\u0000-\u001f\u007f]/g, '').trim()
  if (trimmed.length === 0 || trimmed === '.' || trimmed === '..') {
    return { ok: false, message: 'Enter a note name.' }
  }
  if ([...trimmed].length > MAX_DISPLAY_NAME_CHARS) {
    return { ok: false, message: 'Keep the note name under 255 characters.' }
  }
  return { ok: true, value: trimmed }
}

export function toDocumentView(document: NoteDocument, progress?: DocumentProgressView): DocumentView {
  return {
    id: document.id,
    topicId: document.topicId,
    moduleId: document.moduleId ?? null,
    taskId: document.taskId ?? null,
    name: document.originalName,
    ext: document.ext,
    mime: document.mime,
    sizeBytes: document.sizeBytes,
    status: document.status,
    pageCount: document.pageCount,
    thumbAvailable: document.thumbAvailable,
    previewPdfAvailable: document.previewPdfAvailable,
    previewSource: document.previewSource,
    progress: progress ? { ...progress } : { ...EMPTY_PROGRESS },
    createdAt: document.createdAt,
    updatedAt: document.updatedAt,
  }
}

export function toProgressView(progress: StoredProgress): DocumentProgressView {
  return {
    percent: progress.percent,
    maxPercent: progress.maxPercent,
    page: progress.page,
    pageCount: progress.pageCount,
    scrollRatio: progress.scrollRatio,
  }
}

export type ServeKind = 'original' | 'preview' | 'thumb'

/**
 * Headers for a later file route. SVG is never image/svg+xml, and nothing is text/html.
 * The thumbnail is always a PNG.
 */
export function serveHeaders(
  ext: Extension,
  kind: ServeKind,
): { contentType: string; disposition: 'inline' | 'attachment' } {
  if (kind === 'thumb') {
    return { contentType: 'image/png', disposition: 'inline' }
  }
  if (kind === 'preview') {
    return { contentType: 'application/pdf', disposition: 'inline' }
  }
  if (ext === 'svg') {
    return { contentType: 'application/octet-stream', disposition: 'attachment' }
  }
  if (ext === 'txt' || ext === 'md') {
    return { contentType: 'text/plain; charset=utf-8', disposition: 'inline' }
  }
  const inline =
    ext === 'pdf' || ext === 'png' || ext === 'jpg' || ext === 'jpeg' || ext === 'gif' || ext === 'webp' || ext === 'avif'
  return {
    contentType: MIME[ext],
    disposition: inline ? 'inline' : 'attachment',
  }
}

export function extensionFromFilename(filename: string): Extension | null {
  const base = basename(filename)
  const dot = base.lastIndexOf('.')
  if (dot <= 0 || dot === base.length - 1) return null
  const ext = base.slice(dot + 1).toLowerCase()
  return isExtension(ext) ? ext : null
}

export function displayNameFromFilename(filename: string, ext: Extension): string {
  const cleaned = basename(filename)
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
  const chars = [...cleaned]
  if (chars.length === 0 || cleaned === '.' || cleaned === '..') return `untitled.${ext}`
  if (chars.length <= MAX_DISPLAY_NAME_CHARS) return chars.join('')
  return chars.slice(0, MAX_DISPLAY_NAME_CHARS).join('')
}

function basename(filename: string): string {
  const normalized = filename.replace(/\\/g, '/')
  const parts = normalized.split('/')
  return parts[parts.length - 1] ?? ''
}
