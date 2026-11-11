import type { IncomingMessage, ServerResponse } from 'node:http'

import type { FocusSessionRepository } from './repository'
import {
  applyHeartbeat,
  isHeartbeatWrite,
  parseHeartbeat,
  readStudyWeek,
  type StudyTimeRepository,
  type StudyWeekQuery,
} from './study-time'

const MAX_BODY_BYTES = 16 * 1024

export type SendJson = (res: ServerResponse, status: number, body: unknown) => void

export type StudyRequestDeps = {
  focusSessions: FocusSessionRepository
  studyTime: StudyTimeRepository
}

/**
 * Frontend paths from the Notes page. The rows are planning data:
 * viewer slices live here, and pomodoro hours are read from focus sessions.
 */
export async function handleStudyRequest(
  req: IncomingMessage,
  res: ServerResponse,
  studentId: string,
  ownsDocument: (documentId: string) => Promise<boolean>,
  sendJson: SendJson,
  deps: StudyRequestDeps,
): Promise<void> {
  const pathname = pathnameOf(req)
  if (pathname === '/api/notes/study-week') {
    if (req.method !== 'GET') {
      req.resume()
      sendJson(res, 405, { error: 'method_not_allowed' })
      return
    }
    req.resume()
    const result = await readStudyWeek(studentId, weekQuery(req), {
      repository: deps.studyTime,
      focusSessions: deps.focusSessions,
    })
    sendJson(res, result.status, result.body)
    return
  }

  if (pathname === '/api/notes/study-sessions/heartbeat') {
    if (req.method !== 'POST') {
      req.resume()
      sendJson(res, 405, { error: 'method_not_allowed' })
      return
    }
    const body = await readBody(req)
    if (!body.ok) {
      sendJson(res, 400, { error: 'invalid_body', message: 'Heartbeat was not accepted.' })
      return
    }
    const parsed = parseHeartbeat(body.value)
    if (!isHeartbeatWrite(parsed)) {
      sendJson(res, parsed.status, parsed.body)
      return
    }
    if (!(await ownsDocument(parsed.value.documentId))) {
      sendJson(res, 404, { error: 'not_found' })
      return
    }
    const saved = await applyHeartbeat(studentId, parsed.value, deps.studyTime)
    sendJson(res, saved.status, saved.body)
    return
  }

  req.resume()
  sendJson(res, 404, { error: 'not_found' })
}

function weekQuery(req: IncomingMessage): StudyWeekQuery {
  let url: URL
  try {
    url = new URL(req.url ?? '/', 'http://127.0.0.1')
  } catch {
    return { week: null, timeZone: null }
  }
  const weeks = url.searchParams.getAll('week')
  const zones = url.searchParams.getAll('tz')
  return {
    week: weeks.length === 1 ? weeks[0] ?? null : weeks.length === 0 ? null : 'invalid',
    timeZone: zones.length === 1 ? zones[0] ?? null : null,
  }
}

function pathnameOf(req: IncomingMessage): string | null {
  try {
    return new URL(req.url ?? '/', 'http://127.0.0.1').pathname
  } catch {
    return null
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
