import type { IncomingMessage, ServerResponse } from 'node:http'

import {
  BodyError,
  decodePathSegment,
  isRecord,
  parseRequestUrl,
  readJson,
  type SendJson,
} from '../http/request.js'
import { readStudyLink } from '../study-link.js'
import {
  FocusSessionError,
  MAX_DURATION_SECONDS,
  MIN_DURATION_SECONDS,
  isFocusSessionMode,
  type FocusSessionContext,
  type FocusSessionMode,
  type FocusSessionStore,
} from './focus-session.js'

const CAPABILITY_HEADER = 'focus-capability'
const STOP_PATH = /^\/api\/focus-sessions\/([^/]+)\/stop$/
const CONTINUE_PATH = /^\/api\/focus-sessions\/([^/]+)\/continue$/
const SESSION_PATH = /^\/api\/focus-sessions\/([^/]+)$/
const PAGE_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * HTTP routes for focus sessions (`/api/focus-sessions*`).
 * Returns true if the pathname matched a focus-session route.
 */
export async function handleFocusSessionRequest(
  planning: FocusSessionStore,
  pathname: string,
  req: IncomingMessage,
  res: ServerResponse,
  studentId: string | null,
  sendJson: SendJson,
): Promise<boolean> {
  if (pathname === '/api/focus-sessions') {
    if (req.method === 'GET') {
      listSessions(planning, req, res, studentId, sendJson)
      return true
    }
    if (req.method !== 'POST') {
      req.resume()
      sendJson(res, 405, { error: 'method_not_allowed' })
      return true
    }
    await createSession(planning, req, res, studentId, sendJson)
    return true
  }

  const stopMatch = STOP_PATH.exec(pathname)
  if (stopMatch) {
    if (req.method !== 'POST') {
      req.resume()
      sendJson(res, 405, { error: 'method_not_allowed' })
      return true
    }
    const id = decodePathSegment(stopMatch[1])
    if (id === null) {
      req.resume()
      sendJson(res, 400, { error: 'invalid_path' })
      return true
    }
    await stopSession(planning, id, req, res, studentId, sendJson)
    return true
  }

  const continueMatch = CONTINUE_PATH.exec(pathname)
  if (continueMatch) {
    if (req.method !== 'POST') {
      req.resume()
      sendJson(res, 405, { error: 'method_not_allowed' })
      return true
    }
    const id = decodePathSegment(continueMatch[1])
    if (id === null) {
      req.resume()
      sendJson(res, 400, { error: 'invalid_path' })
      return true
    }
    await continueSession(planning, id, req, res, studentId, sendJson)
    return true
  }

  const sessionMatch = SESSION_PATH.exec(pathname)
  if (sessionMatch) {
    req.resume()
    if (req.method !== 'GET') {
      sendJson(res, 405, { error: 'method_not_allowed' })
      return true
    }
    const id = decodePathSegment(sessionMatch[1])
    if (id === null) {
      sendJson(res, 400, { error: 'invalid_path' })
      return true
    }
    readSession(planning, id, req, res, studentId, sendJson)
    return true
  }

  return false
}

async function createSession(
  planning: FocusSessionStore,
  req: IncomingMessage,
  res: ServerResponse,
  studentId: string | null,
  sendJson: SendJson,
): Promise<void> {
  let body: unknown
  try {
    body = await readJson(req)
  } catch (error) {
    if (error instanceof BodyError) {
      sendJson(res, 400, { error: 'invalid_body' })
      return
    }
    throw error
  }

  const created = readCreate(body)
  if (created === null) {
    sendJson(res, 400, { error: 'invalid_body' })
    return
  }

  try {
    const context: FocusSessionContext = {
      studentId,
      mode: created.mode,
      moduleId: created.moduleId,
      taskId: created.taskId,
    }
    if (created.id !== undefined && created.capability !== undefined) {
      context.id = created.id
      context.capability = created.capability
    }
    const session = planning.startFocusSession(created.durationSeconds, context)
    sendJson(res, 201, session)
  } catch (error) {
    writeSessionError(res, error, sendJson)
  }
}

function listSessions(
  planning: FocusSessionStore,
  req: IncomingMessage,
  res: ServerResponse,
  studentId: string | null,
  sendJson: SendJson,
): void {
  req.resume()
  const range = readRange(req)
  if (range === null) {
    sendJson(res, 400, { error: 'invalid_query' })
    return
  }
  if (studentId === null) {
    sendJson(res, 200, { sessions: [] })
    return
  }
  sendJson(res, 200, { sessions: planning.listFocusSessions(range, studentId) })
}

async function stopSession(
  planning: FocusSessionStore,
  id: string,
  req: IncomingMessage,
  res: ServerResponse,
  studentId: string | null,
  sendJson: SendJson,
): Promise<void> {
  let body: unknown = null
  try {
    body = await readJson(req, { allowEmpty: true })
  } catch (error) {
    if (error instanceof BodyError) {
      sendJson(res, 400, { error: 'invalid_body' })
      return
    }
    throw error
  }
  try {
    const context = sessionContext(studentId, req)
    const claimed = readClaimedDuration(body)
    if (claimed !== undefined) context.durationSeconds = claimed
    const leftAt = readLeftAt(body)
    if (leftAt) context.leftAt = leftAt
    const generation = readResumeGeneration(body)
    if (generation !== undefined) context.resumeGeneration = generation
    const pageId = readPageId(body, 'pageId')
    if (pageId) context.pageId = pageId
    const stopped = planning.endFocusSession(id, context)
    sendJson(res, 200, stopped)
  } catch (error) {
    writeSessionError(res, error, sendJson)
  }
}

async function continueSession(
  planning: FocusSessionStore,
  id: string,
  req: IncomingMessage,
  res: ServerResponse,
  studentId: string | null,
  sendJson: SendJson,
): Promise<void> {
  let body: unknown = null
  try {
    body = await readJson(req, { allowEmpty: true })
  } catch (error) {
    if (error instanceof BodyError) {
      sendJson(res, 400, { error: 'invalid_body' })
      return
    }
    throw error
  }
  try {
    const context = sessionContext(studentId, req)
    const claimed = readClaimedDuration(body)
    if (claimed !== undefined) context.durationSeconds = claimed
    const pageId = readPageId(body, 'pageId')
    if (pageId) context.pageId = pageId
    const previousPageId = readPageId(body, 'previousPageId')
    if (previousPageId) context.previousPageId = previousPageId
    const session = planning.continueFocusSession(id, context)
    sendJson(res, 200, session)
  } catch (error) {
    writeSessionError(res, error, sendJson)
  }
}

function readSession(
  planning: FocusSessionStore,
  id: string,
  req: IncomingMessage,
  res: ServerResponse,
  studentId: string | null,
  sendJson: SendJson,
): void {
  try {
    const session = planning.getFocusSession(id, sessionContext(studentId, req))
    sendJson(res, 200, session)
  } catch (error) {
    writeSessionError(res, error, sendJson)
  }
}

function sessionContext(studentId: string | null, req: IncomingMessage): FocusSessionContext {
  const context: FocusSessionContext = { studentId }
  const capability = readCapability(req)
  if (capability !== undefined) context.capability = capability
  return context
}

function writeSessionError(res: ServerResponse, error: unknown, sendJson: SendJson): void {
  if (!(error instanceof FocusSessionError)) throw error
  if (error.code === 'not_found') {
    sendJson(res, 404, { error: 'not_found' })
    return
  }
  if (error.code === 'cancelled' || error.code === 'already_stopped') {
    sendJson(res, 409, { error: error.code })
    return
  }
  if (error.code === 'over_capacity' || error.code === 'rate_limited') {
    res.setHeader('Retry-After', '1')
    sendJson(res, 429, { error: error.code })
    return
  }
  sendJson(res, 400, { error: 'invalid_body' })
}

function readCreate(
  body: unknown,
): {
  durationSeconds: number
  mode: FocusSessionMode
  id?: string
  capability?: string
  moduleId: string | null
  taskId: string | null
} | null {
  const durationSeconds = readDuration(body)
  if (durationSeconds === null || !isRecord(body)) return null
  let mode: FocusSessionMode = 'work'
  if (Object.hasOwn(body, 'mode')) {
    if (!isFocusSessionMode(body.mode)) return null
    mode = body.mode
  }
  const link = readStudyLink(body)
  if (!link.ok) return null
  const hasId = Object.hasOwn(body, 'id')
  const hasCapability = Object.hasOwn(body, 'capability')
  if (hasId !== hasCapability) return null
  if (!hasId) return { durationSeconds, mode, moduleId: link.link.moduleId, taskId: link.link.taskId }
  if (typeof body.id !== 'string' || typeof body.capability !== 'string') return null
  return {
    durationSeconds,
    mode,
    id: body.id,
    capability: body.capability,
    moduleId: link.link.moduleId,
    taskId: link.link.taskId,
  }
}

function readCapability(req: IncomingMessage): string | undefined {
  const value = req.headers[CAPABILITY_HEADER]
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  if (trimmed.length === 0 || trimmed.length > 256) return undefined
  return trimmed
}

function readPageId(body: unknown, key: 'pageId' | 'previousPageId'): string | undefined {
  if (!isRecord(body) || !Object.hasOwn(body, key)) return undefined
  const value = body[key]
  if (typeof value !== 'string' || !PAGE_ID_RE.test(value)) return undefined
  return value
}

function readResumeGeneration(body: unknown): number | undefined {
  if (!isRecord(body) || !Object.hasOwn(body, 'resumeGeneration')) return undefined
  const value = body.resumeGeneration
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) return undefined
  return value
}

function readLeftAt(body: unknown): Date | undefined {
  if (!isRecord(body) || !Object.hasOwn(body, 'leftAt')) return undefined
  const value = body.leftAt
  if (typeof value !== 'string') return undefined
  const parsed = Date.parse(value)
  if (!Number.isFinite(parsed)) return undefined
  return new Date(parsed)
}

function readClaimedDuration(body: unknown): number | undefined {
  if (!isRecord(body) || !Object.hasOwn(body, 'durationSeconds')) return undefined
  const value = body.durationSeconds
  if (typeof value !== 'number' || !Number.isInteger(value)) return undefined
  return value
}

function readDuration(body: unknown): number | null {
  if (!isRecord(body) || !Object.hasOwn(body, 'durationSeconds')) return null
  const value = body.durationSeconds
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < MIN_DURATION_SECONDS ||
    value > MAX_DURATION_SECONDS
  ) {
    return null
  }
  return value
}

function readRange(req: IncomingMessage): 'week' | 'month' | null {
  const url = parseRequestUrl(req)
  if (!url) return null
  const values = url.searchParams.getAll('range')
  const range = values.length === 1 ? values[0] : undefined
  if (range === 'week' || range === 'month') return range
  return null
}
