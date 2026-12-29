import type { IncomingMessage, ServerResponse } from 'node:http'

import { decodePathSegment, readJsonResult, type SendJson } from '../http/request.js'
import { isUuid } from './domain.js'
import { sendLibrary, TOPIC_PATH } from './httpShared.js'
import type { NotesService } from './service.js'

export async function handleTopics(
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
    const body = await readJsonResult(req)
    if (!body.ok) {
      sendJson(res, 400, { error: 'invalid_body', message: 'Enter a topic name.' })
      return
    }
    sendLibrary(res, await service.createTopic(studentId, body.value), sendJson)
    return
  }

  const match = TOPIC_PATH.exec(pathname)
  const topicId = match ? decodePathSegment(match[1]) : null
  if (!topicId || !isUuid(topicId.toLowerCase())) {
    req.resume()
    sendJson(res, 404, { error: 'not_found' })
    return
  }
  if (req.method === 'PATCH') {
    const body = await readJsonResult(req)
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
