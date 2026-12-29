import type { IncomingMessage, ServerResponse } from 'node:http'

import { pathnameOf, readJsonResult, type SendJson } from '../http/request.js'
import { SETTINGS_INVALID } from './domain.js'
import { TransitionSettingsError, type TransitionSettingsService } from './service.js'

const MAX_BODY_BYTES = 8 * 1024

export type { SendJson }

/**
 * Owner routes for heads-up preferences. The HTTP edge resolves the student
 * first. The body cannot name another student. A guest is rejected before this runs.
 */
export async function handleTransitionRequest(
  req: IncomingMessage,
  res: ServerResponse,
  studentId: string,
  service: TransitionSettingsService,
  sendJson: SendJson,
): Promise<void> {
  const pathname = pathnameOf(req)
  if (pathname !== '/api/transition-warnings') {
    req.resume()
    sendJson(res, 404, { error: 'not_found' })
    return
  }

  try {
    if (req.method === 'GET') {
      req.resume()
      sendJson(res, 200, service.read(studentId))
      return
    }
    if (req.method !== 'PUT') {
      req.resume()
      sendJson(res, 405, { error: 'method_not_allowed' })
      return
    }
    const body = await readJsonResult(req, MAX_BODY_BYTES)
    if (!body.ok) {
      sendJson(res, 400, { error: 'invalid_body', message: SETTINGS_INVALID })
      return
    }
    sendJson(res, 200, service.save(studentId, body.value))
  } catch (error) {
    if (error instanceof TransitionSettingsError) {
      sendJson(res, error.status, { error: error.code, message: error.message })
      return
    }
    throw error
  }
}
