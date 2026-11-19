import type { IncomingMessage, ServerResponse } from 'node:http'

import { BODY_INVALID } from './domain.js'
import { ReflectionError, type ReflectionService } from './service.js'

const MAX_BODY_BYTES = 16 * 1024

export type SendJson = (res: ServerResponse, status: number, body: unknown) => void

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
  const url = parseUrl(req)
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
    const body = await readBody(req)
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

function parseUrl(req: IncomingMessage): URL | null {
  try {
    return new URL(req.url ?? '/', 'http://127.0.0.1')
  } catch {
    return null
  }
}
