import type { IncomingMessage, ServerResponse } from 'node:http'

import { CHECK_IN_INVALID } from './domain.js'
import { CheckInError, type CheckInService } from './service.js'

const MAX_BODY_BYTES = 16 * 1024

export type SendJson = (res: ServerResponse, status: number, body: unknown) => void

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
    const body = await readBody(req)
    if (!body.ok) {
      sendJson(res, 400, { error: 'invalid_body', message: CHECK_IN_INVALID })
      return
    }
    const saved = service.save(studentId, body.value)
    sendJson(res, saved.created ? 201 : 200, { ...saved.view, kept: saved.kept })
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
