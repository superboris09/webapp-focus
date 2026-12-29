import type { IncomingMessage, ServerResponse } from 'node:http'

import {
  decodePathSegment,
  isRecord,
  pathnameOf,
  readJsonResult,
  type SendBytes,
  type SendJson,
} from '../http/request.js'
import {
  fileHeaders,
  readKind,
  sendLibrary,
  SHARE_FILE,
  SHARE_PATH,
  shareDays,
  sharePageUrl,
} from './httpShared.js'
import type { NotesService } from './service.js'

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
    const token = decodePathSegment(fileMatch[1])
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
  const token = decodePathSegment(match[1])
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

export async function handleShareOwner(
  req: IncomingMessage,
  res: ServerResponse,
  studentId: string,
  documentId: string,
  service: NotesService,
  sendJson: SendJson,
): Promise<void> {
  if (req.method === 'POST') {
    const body = await readJsonResult(req)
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
