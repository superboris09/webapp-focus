import type { IncomingMessage, ServerResponse } from 'node:http'

import { pathnameOf, readJsonResult, type SendJson } from '../http/request.js'
import { CHECK_IN_INVALID } from './domain.js'
import { CheckInError, type CheckInService } from './service.js'

export type { SendJson }

/**
 * Owner routes for check-ins. The HTTP edge resolves the student first.
 * Another student's row is a conflict when the id collides, and is invisible
 * in the list. A guest is rejected before this runs.
 */
export async function handleCheckInRequest(
  req: IncomingMessage,
  res: ServerResponse,
  studentId: string,
  service: CheckInService,
  sendJson: SendJson,
): Promise<void> {
  const pathname = pathnameOf(req)
  if (pathname !== '/api/check-ins') {
    req.resume()
    sendJson(res, 404, { error: 'not_found' })
    return
  }

  try {
    if (req.method === 'GET') {
      req.resume()
      sendJson(res, 200, { items: service.list(studentId) })
      return
    }
    if (req.method !== 'POST') {
      req.resume()
      sendJson(res, 405, { error: 'method_not_allowed' })
      return
    }
    const body = await readJsonResult(req)
    if (!body.ok) {
      sendJson(res, 400, { error: 'invalid_body', message: CHECK_IN_INVALID })
      return
    }
    const saved = service.save(studentId, body.value)
    sendJson(res, saved.created ? 201 : 200, saved.view)
  } catch (error) {
    if (error instanceof CheckInError) {
      sendJson(res, error.status, {
        error: error.code,
        message: error.message,
        ...(error.view ? { item: error.view } : {}),
      })
      return
    }
    throw error
  }
}
