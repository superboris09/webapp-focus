import type { IncomingMessage, ServerResponse } from 'node:http'

import { pathnameOf, readJsonResult, type SendJson } from '../http/request.js'
import { LearningDocumentError } from './learning-service.js'

const PLANNING_JSON_BYTES = 512 * 1024
const ACTIVITY_JSON_BYTES = 8 * 1024 * 1024

type PlanningSettingsService = ReturnType<typeof import('./learning-service.js').createPlanningSettingsService>
type LearningActivityService = ReturnType<typeof import('./learning-service.js').createLearningActivityService>

export async function handlePlanningSettingsRequest(
  req: IncomingMessage,
  res: ServerResponse,
  studentId: string,
  service: PlanningSettingsService,
  sendJson: SendJson,
): Promise<void> {
  const pathname = pathnameOf(req)
  if (pathname !== '/api/planning-settings') {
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
    const body = await readJsonResult(req, PLANNING_JSON_BYTES)
    if (!body.ok) {
      sendJson(res, 400, { error: 'invalid_body' })
      return
    }
    sendJson(res, 200, service.save(studentId, body.value))
  } catch (error) {
    writeDocumentError(res, error, sendJson)
  }
}

export async function handleLearningActivityRequest(
  req: IncomingMessage,
  res: ServerResponse,
  studentId: string,
  service: LearningActivityService,
  sendJson: SendJson,
): Promise<void> {
  const pathname = pathnameOf(req)
  if (pathname !== '/api/learning-activity') {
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
    const body = await readJsonResult(req, ACTIVITY_JSON_BYTES)
    if (!body.ok) {
      sendJson(res, 400, { error: 'invalid_body' })
      return
    }
    sendJson(res, 200, service.save(studentId, body.value))
  } catch (error) {
    writeDocumentError(res, error, sendJson)
  }
}

function writeDocumentError(res: ServerResponse, error: unknown, sendJson: SendJson): void {
  if (error instanceof LearningDocumentError) {
    sendJson(res, error.status, { error: error.code, message: error.message })
    return
  }
  throw error
}
