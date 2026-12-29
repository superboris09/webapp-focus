import type { IncomingMessage, ServerResponse } from 'node:http'

import { parseRequestUrl, readJsonResult, type SendJson } from '../http/request.js'
import { BODY_INVALID } from './domain.js'
import { ReflectionError, type ReflectionService } from './service.js'

export type { SendJson }

/**
 * One aggregated read for the week, and one upsert for the reflection.
 * The HTTP edge resolves the student first. Queries and writes use that id only.
 */
export async function handleReflectionRequest(
  req: IncomingMessage,
  res: ServerResponse,
  studentId: string,
  service: ReflectionService,
  sendJson: SendJson,
): Promise<void> {
  const url = parseRequestUrl(req)
  if (!url || url.pathname !== '/api/weekly-reflection') {
    req.resume()
    sendJson(res, 404, { error: 'not_found' })
    return
  }

  try {
    if (req.method === 'GET') {
      req.resume()
      const weekValues = url.searchParams.getAll('weekStart')
      const zoneValues = url.searchParams.getAll('timeZone')
      if (weekValues.length > 1 || zoneValues.length > 1) {
        sendJson(res, 400, { error: 'invalid_body', message: 'Choose one week.' })
        return
      }
      const summary = service.aggregate(studentId, weekValues[0] ?? '', zoneValues[0] ?? '')
      sendJson(res, 200, summary)
      return
    }
    if (req.method !== 'PUT') {
      req.resume()
      sendJson(res, 405, { error: 'method_not_allowed' })
      return
    }
    const body = await readJsonResult(req)
    if (!body.ok) {
      sendJson(res, 400, { error: 'invalid_body', message: BODY_INVALID })
      return
    }
    const saved = service.save(studentId, body.value)
    sendJson(res, saved.created ? 201 : 200, { ...saved.view, kept: saved.kept })
  } catch (error) {
    if (error instanceof ReflectionError) {
      sendJson(res, error.status, { error: error.code, message: error.message })
      return
    }
    throw error
  }
}
