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

export type UploadFileErrorCode = 'unsupported_type' | 'too_large' | 'quota_exceeded' | 'too_many_files'

export type UploadFileError = {
  name: string
  error: UploadFileErrorCode
}

const EMPTY_PROGRESS: DocumentProgressView = {
  percent: 0,
  maxPercent: 0,
  page: null,
  pageCount: null,
  scrollRatio: null,
}

/** Progress writes are a later PR. The view still carries the agreed empty shape. */
export function toDocumentView(document: NoteDocument): DocumentView {
  return {
    id: document.id,
    topicId: document.topicId,
    name: document.originalName,
    ext: document.ext,
    mime: document.mime,
    sizeBytes: document.sizeBytes,
    status: document.status,
    pageCount: document.pageCount,
    thumbAvailable: document.thumbAvailable,
    previewPdfAvailable: document.previewPdfAvailable,
    previewSource: document.previewSource,
    progress: { ...EMPTY_PROGRESS },
    createdAt: document.createdAt,
    updatedAt: document.updatedAt,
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
