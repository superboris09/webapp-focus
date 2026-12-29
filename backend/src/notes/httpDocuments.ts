import type { IncomingMessage, ServerResponse } from 'node:http'

import { decodePathSegment, readJsonResult, type SendBytes, type SendJson } from '../http/request.js'
import { isUuid } from './domain.js'
import { handleShareOwner } from './httpShare.js'
import {
  DOCUMENT_ACTION,
  fileHeaders,
  readDocumentFilter,
  readKind,
  sendLibrary,
} from './httpShared.js'
import type { NotesService } from './service.js'

export async function handleDocuments(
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
    const body = await readJsonResult(req)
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
  const documentId = decodePathSegment(match[1])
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
    const body = await readJsonResult(req)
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
    const body = await readJsonResult(req)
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
