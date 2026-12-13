import type { IncomingMessage, ServerResponse } from 'node:http'

import { isUuid, type DocumentFilter } from './domain.js'
import type { FilePayload, LibraryResult } from './library.js'
import type { NotesService } from './service.js'

const MAX_BODY_BYTES = 16 * 1024
const DOCUMENT_ACTION = /^\/api\/notes\/documents\/([^/]+)(?:\/(file|thumb|progress|share))?$/
const TOPIC_PATH = /^\/api\/notes\/topics\/([^/]+)$/
const SHARE_FILE = /^\/api\/share\/n\/([^/]+)\/file$/
const SHARE_PATH = /^\/api\/share\/n\/([^/]+)$/

export type SendJson = (res: ServerResponse, status: number, body: unknown) => void

export type SendBytes = (
  res: ServerResponse,
  status: number,
  bytes: Buffer,
  headers: Record<string, string>,
) => void

/**
 * Owner routes. The HTTP edge resolves the student before this runs.
 * Study week and viewer heartbeats are not handled here; planning owns them.
 */
export async function handleNotesRequest(
  req: IncomingMessage,
  res: ServerResponse,
  studentId: string,
  service: NotesService,
  sendJson: SendJson,
  sendBytes: SendBytes,
): Promise<void> {
  const pathname = pathnameOf(req)
  if (pathname === null) {
    req.resume()
    sendJson(res, 400, { error: 'invalid_path' })
    return
  }

  if (pathname === '/api/notes/topics' || TOPIC_PATH.test(pathname)) {
    await handleTopics(req, res, pathname, studentId, service, sendJson)
    return
  }

  if (pathname === '/api/notes/documents' || pathname.startsWith('/api/notes/documents/')) {
    await handleDocuments(req, res, pathname, studentId, service, sendJson, sendBytes)
    return
  }

  req.resume()
  sendJson(res, 404, { error: 'not_found' })
}

/** The only unauthenticated notes route. The token is the capability. */
export async function handlePublicShare(
  req: IncomingMessage,
  res: ServerResponse,
  service: NotesService,
  sendJson: SendJson,
  sendBytes: SendBytes,
): Promise<void> {
  const pathname = pathnameOf(req)
  const fileMatch = pathname === null ? null : SHARE_FILE.exec(pathname)
  if (fileMatch) {
    if (req.method !== 'GET') {
      req.resume()
      sendJson(res, 405, { error: 'method_not_allowed' })
      return
    }
    req.resume()
    const token = decodePart(fileMatch[1])
    const kind = readKind(req)
    if (token === null || kind === 'invalid') {
      sendJson(res, kind === 'invalid' && token !== null ? 400 : 404, kind === 'invalid' && token !== null
        ? { error: 'invalid_query', message: 'kind must be original or preview.' }
        : { error: 'not_found' })
      return
    }
    const file = await service.readSharedFile(token, kind)
    if (!file) {
      sendJson(res, 404, { error: 'not_found' })
      return
    }
    sendBytes(res, 200, file.bytes, fileHeaders(file))
    return
  }

  const match = pathname === null ? null : SHARE_PATH.exec(pathname)
  if (!match) {
    req.resume()
    sendJson(res, 404, { error: 'not_found' })
    return
  }
  if (req.method !== 'GET') {
    req.resume()
    sendJson(res, 405, { error: 'method_not_allowed' })
    return
  }
  req.resume()
  const token = decodePart(match[1])
  if (token === null) {
    sendJson(res, 404, { error: 'not_found' })
    return
  }
  const note = await service.readShare(token)
  if (!note) {
    sendJson(res, 404, { error: 'not_found' })
    return
  }
  sendJson(res, 200, note)
}

async function handleTopics(
  req: IncomingMessage,
  res: ServerResponse,
  pathname: string,
  studentId: string,
  service: NotesService,
  sendJson: SendJson,
): Promise<void> {
  if (pathname === '/api/notes/topics') {
    if (req.method === 'GET') {
      req.resume()
      const result = await service.listTopics(studentId)
      if (!result.ok) {
        sendJson(res, result.status, result.body)
        return
      }
      sendJson(res, 200, { topics: result.value })
      return
    }
    if (req.method !== 'POST') {
      req.resume()
      sendJson(res, 405, { error: 'method_not_allowed' })
      return
    }
    const body = await readBody(req)
    if (!body.ok) {
      sendJson(res, 400, { error: 'invalid_body', message: 'Enter a topic name.' })
      return
    }
    sendLibrary(res, await service.createTopic(studentId, body.value), sendJson)
    return
  }

  const match = TOPIC_PATH.exec(pathname)
  const topicId = match ? decodePart(match[1]) : null
  if (!topicId || !isUuid(topicId.toLowerCase())) {
    req.resume()
    sendJson(res, 404, { error: 'not_found' })
    return
  }
  if (req.method === 'PATCH') {
    const body = await readBody(req)
    if (!body.ok) {
      sendJson(res, 400, { error: 'invalid_body', message: 'Nothing to update.' })
      return
    }
    sendLibrary(res, await service.updateTopic(studentId, topicId, body.value), sendJson)
    return
  }
  if (req.method === 'DELETE') {
    req.resume()
    const result = await service.deleteTopic(studentId, topicId)
    if (!result.ok) {
      sendJson(res, result.status, result.body)
      return
    }
    sendJson(res, 200, { ok: true, movedDocumentCount: result.value.movedDocumentCount })
    return
  }
  req.resume()
  sendJson(res, 405, { error: 'method_not_allowed' })
}

async function handleDocuments(
  req: IncomingMessage,
  res: ServerResponse,
  pathname: string,
  studentId: string,
  service: NotesService,
  sendJson: SendJson,
  sendBytes: SendBytes,
): Promise<void> {
  if (pathname === '/api/notes/documents') {
    if (req.method === 'GET') {
      req.resume()
      const filter = readDocumentFilter(req)
      if (filter === 'invalid') {
        sendJson(res, 400, { error: 'invalid_query', message: 'topicId is not a topic filter.' })
        return
      }
      const result = await service.listDocuments(studentId, filter)
      if (!result.ok) {
        sendJson(res, result.status, result.body)
        return
      }
      sendJson(res, 200, { documents: result.value })
      return
    }
    if (req.method !== 'POST') {
      req.resume()
      sendJson(res, 405, { error: 'method_not_allowed' })
      return
    }
    const result = await service.upload(studentId, req.headers, req)
    sendJson(res, result.status, result.body)
    return
  }

  if (pathname === '/api/notes/documents/delete') {
    if (req.method !== 'POST') {
      req.resume()
      sendJson(res, 405, { error: 'method_not_allowed' })
      return
    }
    const body = await readBody(req)
    if (!body.ok) {
      sendJson(res, 400, { error: 'invalid_body', message: 'Choose notes to delete.' })
      return
    }
    sendLibrary(res, await service.deleteDocuments(studentId, body.value), sendJson)
    return
  }

  const match = DOCUMENT_ACTION.exec(pathname)
  if (!match) {
    req.resume()
    sendJson(res, 404, { error: 'not_found' })
    return
  }
  const documentId = decodePart(match[1])
  const action = match[2] ?? null
  if (!documentId || !isUuid(documentId.toLowerCase())) {
    req.resume()
    sendJson(res, 404, { error: 'not_found' })
    return
  }

  if (action === 'file') {
    await sendOwnedFile(req, res, studentId, documentId, service, sendJson, sendBytes)
    return
  }
  if (action === 'thumb') {
    if (req.method !== 'GET') {
      req.resume()
      sendJson(res, 405, { error: 'method_not_allowed' })
      return
    }
    req.resume()
    const file = await service.readFile(studentId, documentId, 'thumb')
    if (!file) {
      sendJson(res, 404, { error: 'not_found' })
      return
    }
    sendBytes(res, 200, file.bytes, fileHeaders(file))
    return
  }
  if (action === 'progress') {
    if (req.method !== 'PUT') {
      req.resume()
      sendJson(res, 405, { error: 'method_not_allowed' })
      return
    }
    const body = await readBody(req)
    if (!body.ok) {
      sendJson(res, 400, { error: 'invalid_body', message: 'Progress was not accepted.' })
      return
    }
    sendLibrary(res, await service.saveProgress(studentId, documentId, body.value), sendJson)
    return
  }
  if (action === 'share') {
    await handleShareOwner(req, res, studentId, documentId, service, sendJson)
    return
  }

  if (req.method === 'GET') {
    req.resume()
    const document = await service.getDocument(studentId, documentId)
    if (!document) {
      sendJson(res, 404, { error: 'not_found' })
      return
    }
    sendJson(res, 200, document)
    return
  }
  if (req.method === 'PATCH') {
    const body = await readBody(req)
    if (!body.ok) {
      sendJson(res, 400, { error: 'invalid_body', message: 'Nothing to update.' })
      return
    }
    sendLibrary(res, await service.updateDocument(studentId, documentId, body.value), sendJson)
    return
  }
  if (req.method === 'DELETE') {
    req.resume()
    const removed = await service.deleteDocument(studentId, documentId)
    if (!removed) {
      sendJson(res, 404, { error: 'not_found' })
      return
    }
    sendJson(res, 200, { ok: true })
    return
  }
  req.resume()
  sendJson(res, 405, { error: 'method_not_allowed' })
}

async function handleShareOwner(
  req: IncomingMessage,
  res: ServerResponse,
  studentId: string,
  documentId: string,
  service: NotesService,
  sendJson: SendJson,
): Promise<void> {
  if (req.method === 'POST') {
    const body = await readBody(req)
    if (!body.ok || !isRecord(body.value)) {
      sendJson(res, 400, { error: 'invalid_body', message: 'Share request was not accepted.' })
      return
    }
    const days = shareDays(body.value)
    if (days === null) {
      sendJson(res, 400, { error: 'invalid_body', message: 'Share links last at most 7 days.' })
      return
    }
    const created = await service.createShare(studentId, documentId, days)
    if (!created.ok) {
      sendJson(res, created.status, created.body)
      return
    }
    sendJson(res, 201, {
      url: sharePageUrl(req, created.value.token),
      expiresAt: created.value.expiresAt,
    })
    return
  }
  if (req.method === 'DELETE') {
    req.resume()
    sendLibrary(res, await service.revokeShare(studentId, documentId), sendJson)
    return
  }
  req.resume()
  sendJson(res, 405, { error: 'method_not_allowed' })
}

async function sendOwnedFile(
  req: IncomingMessage,
  res: ServerResponse,
  studentId: string,
  documentId: string,
  service: NotesService,
  sendJson: SendJson,
  sendBytes: SendBytes,
): Promise<void> {
  if (req.method !== 'GET') {
    req.resume()
    sendJson(res, 405, { error: 'method_not_allowed' })
    return
  }
  req.resume()
  const kind = readKind(req)
  if (kind === 'invalid') {
    sendJson(res, 400, { error: 'invalid_query', message: 'kind must be original or preview.' })
    return
  }
  const file = await service.readFile(studentId, documentId, kind)
  if (!file) {
    sendJson(res, 404, { error: 'not_found' })
    return
  }
  sendBytes(res, 200, file.bytes, fileHeaders(file))
}

function sendLibrary<T>(res: ServerResponse, result: LibraryResult<T>, sendJson: SendJson): void {
  if (!result.ok) {
    sendJson(res, result.status, result.body)
    return
  }
  sendJson(res, result.status, result.value)
}

function readDocumentFilter(req: IncomingMessage): DocumentFilter | 'invalid' {
  let url: URL
  try {
    url = new URL(req.url ?? '/', 'http://127.0.0.1')
  } catch {
    return 'invalid'
  }
  const values = url.searchParams.getAll('topicId')
  if (values.length === 0) return { kind: 'all' }
  if (values.length !== 1) return 'invalid'
  const value = values[0] ?? ''
  if (value === 'uncategorized') return { kind: 'uncategorized' }
  const id = value.toLowerCase()
  if (isUuid(id)) return { kind: 'topic', id }
  return 'invalid'
}

function readKind(req: IncomingMessage): 'original' | 'preview' | 'invalid' {
  let url: URL
  try {
    url = new URL(req.url ?? '/', 'http://127.0.0.1')
  } catch {
    return 'invalid'
  }
  const values = url.searchParams.getAll('kind')
  if (values.length !== 1) return 'invalid'
  if (values[0] === 'original' || values[0] === 'preview') return values[0]
  return 'invalid'
}

function shareDays(body: Record<string, unknown>): number | null {
  if (!Object.hasOwn(body, 'expiresInDays')) return 7
  const value = body.expiresInDays
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 7) return null
  return value
}

function sharePageUrl(req: IncomingMessage, token: string): string {
  const configured = publicOrigin(process.env.NOTES_PUBLIC_ORIGIN)
  const origin = configured ?? publicOrigin(typeof req.headers.origin === 'string' ? req.headers.origin : undefined)
  const path = `/share/n/${token}`
  return origin ? `${origin}${path}` : path
}

function publicOrigin(value: string | undefined): string | null {
  if (!value) return null
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return null
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
  if (url.username || url.password) return null
  if (url.pathname !== '/' || url.search || url.hash) return null
  return url.origin
}

function fileHeaders(file: FilePayload): Record<string, string> {
  return {
    'Content-Type': file.contentType,
    'Content-Disposition': contentDisposition(file.disposition, file.filename),
  }
}

function contentDisposition(disposition: 'inline' | 'attachment', filename: string): string {
  const ascii = filename.replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '_') || 'download'
  const encoded = encodeURIComponent(filename).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)
  return `${disposition}; filename="${ascii}"; filename*=UTF-8''${encoded}`
}

function readBody(req: IncomingMessage): Promise<{ ok: true; value: unknown } | { ok: false }> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = []
    let size = 0
    let settled = false
    const fail = () => {
      if (settled) return
      settled = true
      resolve({ ok: false })
    }
    req.on('data', (chunk: Buffer) => {
      if (settled) return
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        fail()
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (settled) return
      settled = true
      const raw = Buffer.concat(chunks).toString('utf8').trim()
      if (raw.length === 0) {
        resolve({ ok: false })
        return
      }
      try {
        resolve({ ok: true, value: JSON.parse(raw) as unknown })
      } catch {
        resolve({ ok: false })
      }
    })
    req.on('error', fail)
  })
}

function pathnameOf(req: IncomingMessage): string | null {
  try {
    return new URL(req.url ?? '/', 'http://127.0.0.1').pathname
  } catch {
    return null
  }
}

function decodePart(raw: string | undefined): string | null {
  if (raw === undefined || raw.length === 0) return null
  try {
    return decodeURIComponent(raw)
  } catch {
    return null
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}
