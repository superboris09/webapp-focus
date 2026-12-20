import type { IncomingMessage, ServerResponse } from 'node:http'

import { aggregatePerformance, isValidTimeZone, type PerformanceFacts } from './domain.js'

export type SendJson = (res: ServerResponse, status: number, body: unknown) => void

export type PerformanceReader = {
  load(studentId: string): PerformanceFacts
}

export async function handlePerformanceRequest(
  req: IncomingMessage,
  res: ServerResponse,
  studentId: string,
  reader: PerformanceReader,
  sendJson: SendJson,
  now: () => Date = () => new Date(),
): Promise<void> {
  const pathname = pathnameOf(req)
  if (pathname !== '/api/performance') {
    req.resume()
    sendJson(res, 404, { error: 'not_found' })
    return
  }
  if (req.method !== 'GET') {
    req.resume()
    sendJson(res, 405, { error: 'method_not_allowed' })
    return
  }
  req.resume()
  const timeZone = queryTimeZone(req)
  if (timeZone === null) {
    sendJson(res, 400, { error: 'invalid_query', message: 'That timezone is not recognized.' })
    return
  }
  const snapshot = aggregatePerformance(reader.load(studentId), {
    studentId,
    timeZone,
    now: now(),
  })
  sendJson(res, 200, snapshot)
}

function queryTimeZone(req: IncomingMessage): string | null {
  let url: URL
  try {
    url = new URL(req.url ?? '/', 'http://127.0.0.1')
  } catch {
    return null
  }
  const raw = url.searchParams.get('tz')
  const timeZone = (raw ?? 'UTC').trim()
  if (!isValidTimeZone(timeZone)) return null
  return timeZone
}

function pathnameOf(req: IncomingMessage): string | null {
  try {
    return new URL(req.url ?? '/', 'http://127.0.0.1').pathname
  } catch {
    return null
  }
}
