import type { IncomingMessage, ServerResponse } from 'node:http'

import { parseRequestUrl, pathnameOf, readJsonResult, type SendJson } from '../http/request.js'
import {
  applyHeartbeat,
  isHeartbeatWrite,
  parseHeartbeat,
  readStudyWeek,
  type StudyTimeRepository,
  type StudyWeekQuery,
} from './study-time.js'

export type { SendJson }

export type StudyRequestDeps = {
  studyTime: StudyTimeRepository
}

/**
 * Frontend paths from the Notes page. The rows are planning data:
 * viewer slices live here. The grey line is last week's viewer time.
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
    const body = await readJsonResult(req)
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
  const url = parseRequestUrl(req)
  if (!url) return { week: null, timeZone: null }
  const weeks = url.searchParams.getAll('week')
  const zones = url.searchParams.getAll('tz')
  return {
    week: weeks.length === 1 ? (weeks[0] ?? null) : weeks.length === 0 ? null : 'invalid',
    timeZone: zones.length === 1 ? (zones[0] ?? null) : null,
  }
}
