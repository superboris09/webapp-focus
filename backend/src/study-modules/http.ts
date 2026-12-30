import type { IncomingMessage, ServerResponse } from 'node:http'

import { decodePathSegment, pathnameOf, readJsonResult, type SendJson } from '../http/request.js'
import { StudyModuleError, type StudyModuleService } from './service.js'

const MODULES_JSON_BYTES = 256 * 1024

export async function handleStudyModuleRequest(
  req: IncomingMessage,
  res: ServerResponse,
  studentId: string,
  service: StudyModuleService,
  sendJson: SendJson,
): Promise<void> {
  const pathname = pathnameOf(req)
  if (pathname === null) {
    req.resume()
    sendJson(res, 400, { error: 'invalid_path' })
    return
  }

  try {
    if (pathname === '/api/study-modules') {
      if (req.method === 'GET') {
        req.resume()
        sendJson(res, 200, service.list(studentId))
        return
      }
      if (req.method === 'POST') {
        const body = await readJsonResult(req, MODULES_JSON_BYTES)
        if (!body.ok) {
          sendJson(res, 400, { error: 'invalid_body' })
          return
        }
        sendJson(res, 201, service.create(studentId, body.value))
        return
      }
      if (req.method === 'PUT') {
        const body = await readJsonResult(req, MODULES_JSON_BYTES)
        if (!body.ok) {
          sendJson(res, 400, { error: 'invalid_body' })
          return
        }
        sendJson(res, 200, service.replace(studentId, body.value))
        return
      }
      req.resume()
      sendJson(res, 405, { error: 'method_not_allowed' })
      return
    }

    const match = /^\/api\/study-modules\/([^/]+)$/.exec(pathname)
    const id = decodePathSegment(match?.[1])
    if (!id) {
      req.resume()
      sendJson(res, 404, { error: 'not_found' })
      return
    }
    if (req.method === 'GET') {
      req.resume()
      sendJson(res, 200, service.get(studentId, id))
      return
    }
    if (req.method === 'PUT') {
      const body = await readJsonResult(req, MODULES_JSON_BYTES)
      if (!body.ok) {
        sendJson(res, 400, { error: 'invalid_body' })
        return
      }
      sendJson(res, 200, service.update(studentId, id, body.value))
      return
    }
    if (req.method === 'DELETE') {
      req.resume()
      service.remove(studentId, id)
      sendJson(res, 200, { ok: true })
      return
    }
    req.resume()
    sendJson(res, 405, { error: 'method_not_allowed' })
  } catch (error) {
    if (error instanceof StudyModuleError) {
      sendJson(res, error.status, { error: error.code, message: error.message })
      return
    }
    throw error
  }
}
