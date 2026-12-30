import type { IncomingMessage, ServerResponse } from 'node:http'

import { pathnameOf, readJsonResult, type SendJson } from '../http/request.js'
import { LearningDocumentError } from '../planning/learning-service.js'
import type { createStudyOrganizerService } from './service.js'

const ORGANIZER_JSON_BYTES = 2 * 1024 * 1024

export async function handleStudyOrganizerRequest(
  req: IncomingMessage,
  res: ServerResponse,
  studentId: string,
  service: ReturnType<typeof createStudyOrganizerService>,
  sendJson: SendJson,
): Promise<void> {
  if (pathnameOf(req) !== '/api/study-organizer') {
    req.resume()
    sendJson(res, 404, { error: 'not_found' })
    return
  }
  try {
    if (req.method === 'GET') {
      req.resume()
      sendJson(res, 200, service.load(studentId))
      return
    }
    if (req.method !== 'PUT') {
      req.resume()
      sendJson(res, 405, { error: 'method_not_allowed' })
      return
    }
    const body = await readJsonResult(req, ORGANIZER_JSON_BYTES)
    if (!body.ok) {
      sendJson(res, 400, { error: 'invalid_body' })
      return
    }
    sendJson(res, 200, service.save(studentId, body.value))
  } catch (error) {
    if (error instanceof LearningDocumentError) {
      sendJson(res, error.status, { error: error.code, message: error.message })
      return
    }
    throw error
  }
}
