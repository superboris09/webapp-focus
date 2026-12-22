import {
  browserTimeZone,
  studyWeekPath,
  timeZoneOrFallback,
  FALLBACK_TIMEZONE,
  type HeartbeatWrite,
  type NoteDocument,
  type NoteTopic,
  type PreviewSource,
  type ProgressWrite,
  type ReadingProgress,
  type ShareLink,
  type SharedNote,
  type StudyDay,
  type StudyWeek,
  type UploadFileError,
} from './notesModel'
import { t } from '../i18n/translate'

/**
 * Same-origin Notes API. `credentials: 'include'` sends the session cookie
 * through the Vite `/api` proxy. Guests receive 401 `{ error: 'unauthenticated' }`
 * on owner routes. Another student's id is 404 `{ error: 'not_found' }`.
 * A missing Notes service is also reported as not found or unavailable so
 * the page can render without it.
 */

const JSON_TIMEOUT_MS = 20_000
const UPLOAD_TIMEOUT_MS = 60_000

export type NotesFailureKind = 'unauthenticated' | 'not_found' | 'invalid' | 'unavailable'

export type NotesFailure = {
  ok: false
  kind: NotesFailureKind
  status: number
  error: string
  message: string
  errors?: UploadFileError[]
}

export type NotesSuccess<T> = {
  ok: true
  status: number
  data: T
}

export type NotesResult<T> = NotesSuccess<T> | NotesFailure

export type UploadOutcome = {
  documents: NoteDocument[]
  errors: UploadFileError[]
}

export function documentThumbUrl(id: string): string {
  return `/api/notes/documents/${encodeURIComponent(id)}/thumb`
}

export function documentFileUrl(id: string, kind: 'original' | 'preview'): string {
  return `/api/notes/documents/${encodeURIComponent(id)}/file?kind=${kind}`
}

export function sharedFileUrl(token: string, kind: 'original' | 'preview'): string {
  return `/api/share/n/${encodeURIComponent(token)}/file?kind=${kind}`
}

export function listTopics(): Promise<NotesResult<NoteTopic[]>> {
  return send('/api/notes/topics', { method: 'GET' }, (body) => {
    if (!isRecord(body) || !Array.isArray(body.topics)) return null
    return body.topics.map(parseTopic).filter((topic): topic is NoteTopic => topic !== null)
  })
}

export function createTopic(name: string): Promise<NotesResult<NoteTopic>> {
  return send('/api/notes/topics', { method: 'POST', json: { name } }, parseTopic)
}

export function updateTopic(
  id: string,
  patch: { name?: string; sortOrder?: number; moduleId?: string | null; taskId?: string | null },
): Promise<NotesResult<NoteTopic>> {
  return send(`/api/notes/topics/${encodeURIComponent(id)}`, { method: 'PATCH', json: patch }, parseTopic)
}

export function deleteTopic(id: string): Promise<NotesResult<{ movedDocumentCount: number }>> {
  return send(`/api/notes/topics/${encodeURIComponent(id)}`, { method: 'DELETE' }, (body) => {
    if (!isRecord(body)) return null
    const moved = body.movedDocumentCount
    return { movedDocumentCount: typeof moved === 'number' ? moved : 0 }
  })
}

export function listDocuments(filter: 'all' | 'uncategorized' | string = 'all'): Promise<NotesResult<NoteDocument[]>> {
  const path =
    filter === 'all'
      ? '/api/notes/documents'
      : `/api/notes/documents?topicId=${encodeURIComponent(filter)}`
  return send(path, { method: 'GET' }, (body) => {
    if (!isRecord(body) || !Array.isArray(body.documents)) return null
    return body.documents.map(parseDocument).filter((doc): doc is NoteDocument => doc !== null)
  })
}

export function getDocument(id: string): Promise<NotesResult<NoteDocument>> {
  return send(`/api/notes/documents/${encodeURIComponent(id)}`, { method: 'GET' }, parseDocument)
}

export function updateDocument(
  id: string,
  patch: { topicId?: string | null; name?: string; moduleId?: string | null; taskId?: string | null },
): Promise<NotesResult<NoteDocument>> {
  return send(`/api/notes/documents/${encodeURIComponent(id)}`, { method: 'PATCH', json: patch }, parseDocument)
}

export function deleteDocument(id: string): Promise<NotesResult<{ ok: true }>> {
  return send(`/api/notes/documents/${encodeURIComponent(id)}`, { method: 'DELETE' }, parseOk)
}

export function deleteDocuments(ids: readonly string[]): Promise<NotesResult<{ deleted: string[] }>> {
  return send('/api/notes/documents/delete', { method: 'POST', json: { ids: [...ids] } }, (body) => {
    if (!isRecord(body)) return null
    const deleted = Array.isArray(body.deleted) ? body.deleted.filter((id): id is string => typeof id === 'string') : []
    return { deleted }
  })
}

export async function uploadDocuments(
  files: readonly File[],
  topicId?: string | null,
): Promise<NotesResult<UploadOutcome>> {
  const form = new FormData()
  for (const file of files) form.append('files', file, file.name)
  if (topicId) form.append('topicId', topicId)
  let response: Response
  try {
    response = await fetch('/api/notes/documents', {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'application/json' },
      body: form,
      signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
    })
  } catch {
    return unavailable()
  }
  const body = await readJson(response)
  if (response.status === 401) return unauthenticated(body)
  if (response.status === 404) return notFound(body)
  const outcome = parseUpload(body)
  if ((response.status === 201 || response.status === 200) && outcome) {
    return { ok: true, status: response.status, data: outcome }
  }
  if (response.status === 400) {
    return {
      ok: false,
      kind: 'invalid',
      status: 400,
      error: errorOf(body) || 'invalid_body',
      message: messageOf(body) || t('errors.nothingUploaded'),
      errors: outcome?.errors ?? [],
    }
  }
  return unavailable(response.status, body)
}

export function saveProgress(id: string, write: ProgressWrite): Promise<NotesResult<ReadingProgress>> {
  return send(
    `/api/notes/documents/${encodeURIComponent(id)}/progress`,
    { method: 'PUT', json: write },
    parseProgressRequired,
  )
}

export function sendHeartbeat(write: HeartbeatWrite): Promise<NotesResult<{ id: string; seconds: number }>> {
  return send('/api/notes/study-sessions/heartbeat', { method: 'POST', json: write }, (body) => {
    if (!isRecord(body) || typeof body.id !== 'string') return null
    const seconds = typeof body.seconds === 'number' ? body.seconds : write.seconds
    return { id: body.id, seconds }
  })
}

export function sendHeartbeatKeepalive(write: HeartbeatWrite) {
  try {
    void fetch('/api/notes/study-sessions/heartbeat', {
      method: 'POST',
      credentials: 'include',
      keepalive: true,
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(write),
    })
  } catch {
    /* The page is going away. */
  }
}

export async function loadStudyWeek(timeZone = browserTimeZone()): Promise<NotesResult<StudyWeek>> {
  const zone = timeZoneOrFallback(timeZone)
  const first = await send(studyWeekPath(zone), { method: 'GET' }, parseStudyWeek)
  if (!first.ok && first.error === 'invalid_query' && zone !== FALLBACK_TIMEZONE) {
    return send(studyWeekPath(FALLBACK_TIMEZONE), { method: 'GET' }, parseStudyWeek)
  }
  return first
}

export function createShareLink(id: string): Promise<NotesResult<ShareLink>> {
  return send(`/api/notes/documents/${encodeURIComponent(id)}/share`, { method: 'POST', json: {} }, parseShareLink)
}

export function revokeShareLinks(id: string): Promise<NotesResult<{ ok: true }>> {
  return send(`/api/notes/documents/${encodeURIComponent(id)}/share`, { method: 'DELETE' }, parseOk)
}

export function loadSharedNote(token: string): Promise<NotesResult<SharedNote>> {
  return send(`/api/share/n/${encodeURIComponent(token)}`, { method: 'GET' }, parseSharedNote)
}

export function saveProgressKeepalive(id: string, write: ProgressWrite) {
  try {
    void fetch(`/api/notes/documents/${encodeURIComponent(id)}/progress`, {
      method: 'PUT',
      credentials: 'include',
      keepalive: true,
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(write),
    })
  } catch {
    /* The page is going away. */
  }
}

type RequestInitJson = {
  method: string
  json?: unknown
}

async function send<T>(path: string, init: RequestInitJson, parse: (body: unknown) => T | null): Promise<NotesResult<T>> {
  let response: Response
  try {
    response = await fetch(path, {
      method: init.method,
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        ...(init.json !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: init.json !== undefined ? JSON.stringify(init.json) : undefined,
      signal: AbortSignal.timeout(JSON_TIMEOUT_MS),
    })
  } catch {
    return unavailable()
  }
  const body = await readJson(response)
  if (response.status === 401) return unauthenticated(body)
  if (response.status === 404) return notFound(body)
  if (response.status === 400) {
    return {
      ok: false,
      kind: 'invalid',
      status: 400,
      error: errorOf(body) || 'invalid_body',
      message: messageOf(body) || t('errors.requestRejected'),
    }
  }
  if (response.ok) {
    const data = parse(body)
    if (data !== null) return { ok: true, status: response.status, data }
  }
  return unavailable(response.status, body)
}

function unavailable(status = 0, body?: unknown): NotesFailure {
  return {
    ok: false,
    kind: 'unavailable',
    status,
    error: errorOf(body) || 'unavailable',
    message: messageOf(body) || t('errors.notesUnavailable'),
  }
}

function unauthenticated(body: unknown): NotesFailure {
  return {
    ok: false,
    kind: 'unauthenticated',
    status: 401,
    error: 'unauthenticated',
    message: messageOf(body) || t('errors.signIn'),
  }
}

function notFound(body: unknown): NotesFailure {
  return {
    ok: false,
    kind: 'not_found',
    status: 404,
    error: errorOf(body) || 'not_found',
    message: messageOf(body) || t('errors.notFound'),
  }
}

function parseOk(body: unknown): { ok: true } | null {
  if (!isRecord(body)) return { ok: true }
  return { ok: true }
}

function parseTopic(value: unknown): NoteTopic | null {
  if (!isRecord(value) || typeof value.id !== 'string' || typeof value.name !== 'string') return null
  return {
    id: value.id,
    name: value.name,
    sortOrder: typeof value.sortOrder === 'number' ? value.sortOrder : 0,
    documentCount: typeof value.documentCount === 'number' ? value.documentCount : 0,
    ...(typeof value.moduleId === 'string' ? { moduleId: value.moduleId } : {}),
    ...(typeof value.taskId === 'string' ? { taskId: value.taskId } : {}),
  }
}

function parseDocument(value: unknown): NoteDocument | null {
  if (!isRecord(value) || typeof value.id !== 'string' || typeof value.name !== 'string') return null
  const status = value.status
  if (status !== 'processing' && status !== 'ready' && status !== 'preview_failed') return null
  return {
    id: value.id,
    topicId: typeof value.topicId === 'string' ? value.topicId : null,
    ...(typeof value.moduleId === 'string' ? { moduleId: value.moduleId } : {}),
    ...(typeof value.taskId === 'string' ? { taskId: value.taskId } : {}),
    name: value.name,
    ext: typeof value.ext === 'string' ? value.ext.toLowerCase() : '',
    mime: typeof value.mime === 'string' ? value.mime : '',
    sizeBytes: typeof value.sizeBytes === 'number' ? value.sizeBytes : 0,
    status,
    pageCount: typeof value.pageCount === 'number' ? value.pageCount : null,
    thumbAvailable: value.thumbAvailable === true,
    previewPdfAvailable: value.previewPdfAvailable === true,
    previewSource: parsePreviewSource(value.previewSource),
    progress: parseProgress(value.progress),
    createdAt: typeof value.createdAt === 'string' ? value.createdAt : '',
    updatedAt: typeof value.updatedAt === 'string' ? value.updatedAt : '',
  }
}

function parsePreviewSource(value: unknown): PreviewSource | null {
  if (
    value === 'pdf' ||
    value === 'libreoffice' ||
    value === 'iwork_embedded' ||
    value === 'image' ||
    value === 'text' ||
    value === 'none'
  ) {
    return value
  }
  return null
}

function parseProgress(value: unknown): ReadingProgress | null {
  if (!isRecord(value)) return null
  if (typeof value.percent !== 'number' && typeof value.maxPercent !== 'number') return null
  return {
    percent: typeof value.percent === 'number' ? value.percent : 0,
    maxPercent: typeof value.maxPercent === 'number' ? value.maxPercent : typeof value.percent === 'number' ? value.percent : 0,
    page: typeof value.page === 'number' ? value.page : null,
    pageCount: typeof value.pageCount === 'number' ? value.pageCount : null,
    scrollRatio: typeof value.scrollRatio === 'number' ? value.scrollRatio : null,
  }
}

function parseProgressRequired(value: unknown): ReadingProgress | null {
  return parseProgress(value)
}

function parseUpload(body: unknown): UploadOutcome | null {
  if (!isRecord(body)) return null
  if (!Array.isArray(body.documents) && !Array.isArray(body.errors)) return null
  const documents = Array.isArray(body.documents)
    ? body.documents.map(parseDocument).filter((doc): doc is NoteDocument => doc !== null)
    : []
  const errors = Array.isArray(body.errors) ? body.errors.map(parseUploadError).filter((error): error is UploadFileError => error !== null) : []
  return { documents, errors }
}

function parseUploadError(value: unknown): UploadFileError | null {
  if (!isRecord(value) || typeof value.name !== 'string') return null
  const error = typeof value.error === 'string' ? value.error : 'unsupported_type'
  return { name: value.name, error }
}

function parseStudyWeek(value: unknown): StudyWeek | null {
  if (!isRecord(value) || !Array.isArray(value.days)) return null
  const days = value.days.map(parseStudyDay).filter((day): day is StudyDay => day !== null)
  return {
    weekStart: typeof value.weekStart === 'string' ? value.weekStart : '',
    timezone: typeof value.timezone === 'string' ? value.timezone : FALLBACK_TIMEZONE,
    days,
    yMax: typeof value.yMax === 'number' ? value.yMax : 10,
    yStep: typeof value.yStep === 'number' ? value.yStep : 2,
  }
}

function parseStudyDay(value: unknown): StudyDay | null {
  if (!isRecord(value) || typeof value.weekday !== 'string') return null
  return {
    date: typeof value.date === 'string' ? value.date : '',
    weekday: value.weekday,
    viewerHours: typeof value.viewerHours === 'number' ? value.viewerHours : 0,
    lastWeekViewerHours: typeof value.lastWeekViewerHours === 'number' ? value.lastWeekViewerHours : 0,
  }
}

function parseShareLink(value: unknown): ShareLink | null {
  if (!isRecord(value) || typeof value.url !== 'string') return null
  return {
    url: value.url,
    expiresAt: typeof value.expiresAt === 'string' ? value.expiresAt : '',
  }
}

function parseSharedNote(value: unknown): SharedNote | null {
  if (!isRecord(value) || !isRecord(value.document)) return null
  if (typeof value.expiresAt !== 'string' || value.expiresAt.length === 0) return null
  const source = value.document
  const status = source.status
  if (status !== 'processing' && status !== 'ready' && status !== 'preview_failed') return null
  if (typeof source.name !== 'string' || source.name.length === 0) return null
  if (typeof source.ext !== 'string' || typeof source.mime !== 'string') return null
  if (typeof source.previewPdfAvailable !== 'boolean' || typeof source.thumbAvailable !== 'boolean') return null
  return {
    document: {
      name: source.name,
      ext: source.ext.toLowerCase(),
      mime: source.mime,
      status,
      previewPdfAvailable: source.previewPdfAvailable,
      thumbAvailable: source.thumbAvailable,
    },
    expiresAt: value.expiresAt,
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function errorOf(body: unknown): string {
  if (!isRecord(body) || typeof body.error !== 'string') return ''
  return body.error
}

function messageOf(body: unknown): string {
  if (!isRecord(body) || typeof body.message !== 'string') return ''
  return body.message.trim()
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json()
  } catch {
    return undefined
  }
}
