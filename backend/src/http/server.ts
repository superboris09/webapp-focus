import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'

import type { App } from '../app.js'
import { IdentityError } from '../identity/index.js'
import { rateLimitMessage } from '../identity/auth-limits.js'
import { OAUTH_PENDING_COOKIE, OAUTH_STATE_COOKIE, clearCookie } from '../identity/cookies.js'
import { readStudyLink } from '../study-link.js'
import { clientAddress } from './client-address.js'
import { requestIsSecure } from './request-security.js'
import { applySecurityHeaders } from './security-headers.js'
import {
  FocusSessionError,
  MAX_DURATION_SECONDS,
  MIN_DURATION_SECONDS,
  isFocusSessionMode,
  type FocusSessionContext,
  type FocusSessionMode,
} from '../planning/index.js'

const ALLOWED_ORIGIN = 'http://127.0.0.1:5173'
/** JSON bodies only. Multipart note uploads use their own reader. */
const MAX_BODY_BYTES = 16 * 1024
const CAPABILITY_HEADER = 'focus-capability'

const STOP_PATH = /^\/api\/focus-sessions\/([^/]+)\/stop$/
const CONTINUE_PATH = /^\/api\/focus-sessions\/([^/]+)\/continue$/
const SESSION_PATH = /^\/api\/focus-sessions\/([^/]+)$/

class BodyError extends Error {
  constructor(readonly code: 'empty' | 'invalid_json' | 'too_large') {
    super(code)
    this.name = 'BodyError'
  }
}

/**
 * JSON HTTP API in the same process as the modules.
 * Account sessions are an httpOnly cookie resolved by identity.
 * Focus sessions are the planning module's repository.
 * The browser calls these routes through the Vite dev proxy, so the
 * session cookie is same-origin. CORS does not allow credentials.
 */
export function startHttpServer(application: App, options?: { trustProxyHops?: number }): Server {
  const trustProxyHops = options?.trustProxyHops ?? 0
  return createServer((req, res) => {
    void dispatch(application, req, res, trustProxyHops).catch((error: unknown) => {
      console.error('request failed', error)
      if (res.headersSent) {
        res.end()
        return
      }
      applySecurityHeaders((name, value) => res.setHeader(name, value))
      sendJson(res, 500, { error: 'internal' })
    })
  })
}

async function dispatch(
  application: App,
  req: IncomingMessage,
  res: ServerResponse,
  trustProxyHops: number,
): Promise<void> {
  applySecurityHeaders((name, value) => res.setHeader(name, value))
  if (req.method === 'OPTIONS') {
    req.resume()
    writeCors(res)
    res.writeHead(204)
    res.end()
    return
  }

  const pathname = pathnameOf(req)
  if (pathname === null) {
    req.resume()
    sendJson(res, 400, { error: 'invalid_path' })
    return
  }

  if (pathname === '/health' || pathname === '/api/health') {
    req.resume()
    if (req.method !== 'GET') {
      sendJson(res, 405, { error: 'method_not_allowed' })
      return
    }
    sendJson(res, 200, pathname === '/api/health' ? { status: 'ok' } : { ok: true })
    return
  }

  if (pathname === '/api/signup' || pathname === '/api/login' || pathname === '/api/logout' || pathname === '/api/me') {
    await dispatchAccount(application, pathname, req, res, trustProxyHops)
    return
  }

  if (pathname === '/api/forgot-password' || pathname === '/api/reset-password') {
    await dispatchPasswordReset(application, pathname, req, res, trustProxyHops)
    return
  }

  if (pathname === '/api/auth/guest' || pathname === '/api/auth/guest/end') {
    await dispatchGuest(application, pathname, req, res, trustProxyHops)
    return
  }

  if (pathname === '/api/auth/providers' || pathname.startsWith('/api/auth/')) {
    await dispatchOAuth(application, pathname, req, res, trustProxyHops)
    return
  }

  if (pathname === '/api/focus-sessions') {
    if (req.method === 'GET') {
      listSessions(application, req, res)
      return
    }
    if (req.method !== 'POST') {
      req.resume()
      sendJson(res, 405, { error: 'method_not_allowed' })
      return
    }
    await createSession(application, req, res)
    return
  }

  const stopMatch = STOP_PATH.exec(pathname)
  if (stopMatch) {
    if (req.method !== 'POST') {
      req.resume()
      sendJson(res, 405, { error: 'method_not_allowed' })
      return
    }
    const id = decodeId(stopMatch[1])
    if (id === null) {
      req.resume()
      sendJson(res, 400, { error: 'invalid_path' })
      return
    }
    await stopSession(application, id, req, res)
    return
  }

  const continueMatch = CONTINUE_PATH.exec(pathname)
  if (continueMatch) {
    if (req.method !== 'POST') {
      req.resume()
      sendJson(res, 405, { error: 'method_not_allowed' })
      return
    }
    const id = decodeId(continueMatch[1])
    if (id === null) {
      req.resume()
      sendJson(res, 400, { error: 'invalid_path' })
      return
    }
    await continueSession(application, id, req, res)
    return
  }

  const sessionMatch = SESSION_PATH.exec(pathname)
  if (sessionMatch) {
    req.resume()
    if (req.method !== 'GET') {
      sendJson(res, 405, { error: 'method_not_allowed' })
      return
    }
    const id = decodeId(sessionMatch[1])
    if (id === null) {
      sendJson(res, 400, { error: 'invalid_path' })
      return
    }
    readSession(application, id, req, res)
    return
  }

  if (pathname === '/api/transition-warnings') {
    const studentId = await authenticatedStudent(application, req, res)
    if (studentId === null) return
    await application.transitionWarnings.handleRequest(req, res, studentId, sendJson)
    return
  }

  if (pathname === '/api/weekly-reflection') {
    const studentId = await authenticatedStudent(application, req, res)
    if (studentId === null) return
    await application.reflection.handleRequest(req, res, studentId, sendJson)
    return
  }

  if (pathname === '/api/check-ins') {
    const studentId = await authenticatedStudent(application, req, res)
    if (studentId === null) return
    await application.checkIn.handleRequest(req, res, studentId, sendJson)
    return
  }

  if (pathname === '/api/performance') {
    const studentId = await authenticatedStudent(application, req, res)
    if (studentId === null) return
    await application.performance.handleRequest(req, res, studentId, sendJson)
    return
  }

  if (pathname === '/api/brain-dump' || pathname.startsWith('/api/brain-dump/')) {
    const studentId = await authenticatedStudent(application, req, res)
    if (studentId === null) return
    await application.brainDump.handleRequest(req, res, studentId, sendJson)
    return
  }

  if (pathname.startsWith('/api/share/n/')) {
    await application.notes.handlePublicShare(req, res, sendJson, sendBytes)
    return
  }

  if (pathname === '/api/notes/study-week' || pathname === '/api/notes/study-sessions/heartbeat') {
    const studentId = await authenticatedStudent(application, req, res)
    if (studentId === null) return
    await application.planning.handleStudyRequest(req, res, studentId, async (documentId) => {
      const document = await application.notes.getDocument(studentId, documentId)
      return document !== null
    }, sendJson)
    return
  }

  if (pathname.startsWith('/api/notes/')) {
    const studentId = await authenticatedStudent(application, req, res)
    if (studentId === null) return
    await application.notes.handleRequest(req, res, studentId, sendJson, sendBytes)
    return
  }

  req.resume()
  sendJson(res, 404, { error: 'not_found' })
}

async function authenticatedStudent(
  application: App,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<string | null> {
  try {
    return application.identity.requireStudent(cookieHeader(req)).id
  } catch (error) {
    req.resume()
    if (error instanceof IdentityError && error.code === 'unauthenticated') {
      sendJson(res, 401, { error: 'unauthenticated', message: error.message })
      return null
    }
    throw error
  }
}

const OAUTH_START = /^\/api\/auth\/(google|facebook)\/start$/
const OAUTH_CALLBACK = /^\/api\/auth\/(google|facebook)\/callback$/

async function dispatchOAuth(
  application: App,
  pathname: string,
  req: IncomingMessage,
  res: ServerResponse,
  trustProxyHops: number,
): Promise<void> {
  const client = { ip: clientAddress(req, trustProxyHops), secure: requestIsSecure(req, trustProxyHops) }

  if (pathname === '/api/auth/providers') {
    req.resume()
    if (req.method !== 'GET') {
      sendJson(res, 405, { error: 'method_not_allowed' })
      return
    }
    sendJson(res, 200, application.oauth.providers())
    return
  }

  if (pathname === '/api/auth/pending') {
    req.resume()
    if (req.method !== 'GET') {
      sendJson(res, 405, { error: 'method_not_allowed' })
      return
    }
    if (oauthRateLimited(application, client.ip, res)) return
    const pending = application.oauth.pending(cookieHeader(req))
    if (!pending) {
      sendJson(res, 401, { error: 'unauthenticated', errors: {}, message: 'Sign in to continue.' })
      return
    }
    sendJson(res, 200, pending)
    return
  }

  if (pathname === '/api/auth/complete') {
    if (req.method !== 'POST') {
      req.resume()
      sendJson(res, 405, { error: 'method_not_allowed' })
      return
    }
    const body = await readAccountBody(application, req, res)
    if (body === undefined) return
    if (oauthRateLimited(application, client.ip, res)) return
    try {
      const result = await application.oauth.complete(body, cookieHeader(req), client)
      sendJson(res, 201, result.student, result.cookies)
    } catch (error) {
      writeIdentityError(res, error)
    }
    return
  }

  const startMatch = OAUTH_START.exec(pathname)
  if (startMatch) {
    req.resume()
    if (req.method !== 'GET') {
      sendJson(res, 405, { error: 'method_not_allowed' })
      return
    }
    if (oauthRateLimited(application, client.ip, res)) return
    const provider = startMatch[1] ?? ''
    const next = queryValue(req, 'next')
    const started = application.oauth.start(provider, next, client)
    sendRedirect(res, started.location, started.cookies)
    return
  }

  const callbackMatch = OAUTH_CALLBACK.exec(pathname)
  if (callbackMatch) {
    req.resume()
    if (req.method !== 'GET') {
      sendJson(res, 405, { error: 'method_not_allowed' })
      return
    }
    if (oauthRateLimited(application, client.ip, res)) return
    const provider = callbackMatch[1] ?? ''
    const finished = await application.oauth.callback(provider, queryParams(req), cookieHeader(req), client)
    sendRedirect(res, finished.location, finished.cookies)
    return
  }

  req.resume()
  sendJson(res, 404, { error: 'not_found' })
}

function queryParams(req: IncomingMessage): URLSearchParams {
  try {
    return new URL(req.url ?? '/', 'http://127.0.0.1').searchParams
  } catch {
    return new URLSearchParams()
  }
}

function queryValue(req: IncomingMessage, name: string): string | null {
  const values = queryParams(req).getAll(name)
  return values.length === 1 ? (values[0] ?? null) : null
}

function sendRedirect(res: ServerResponse, location: string, cookies: string[]): void {
  writeCors(res)
  if (cookies.length > 0) res.setHeader('Set-Cookie', cookies)
  res.writeHead(302, {
    Location: location,
    'Cache-Control': 'no-store',
  })
  res.end()
}

async function dispatchGuest(
  application: App,
  pathname: string,
  req: IncomingMessage,
  res: ServerResponse,
  trustProxyHops: number,
): Promise<void> {
  const secure = requestIsSecure(req, trustProxyHops)
  const client = { ip: clientAddress(req, trustProxyHops), secure }

  if (pathname === '/api/auth/guest') {
    if (req.method !== 'POST') {
      req.resume()
      sendJson(res, 405, { error: 'method_not_allowed' })
      return
    }
    try {
      await readJson(req, { allowEmpty: true })
    } catch (error) {
      if (error instanceof BodyError) {
        writeIdentityError(res, application.identity.malformedAccountRequest())
        return
      }
      throw error
    }
    try {
      const result = await application.identity.startGuest(cookieHeader(req), client)
      sendJson(res, 201, result.student, result.setCookie)
    } catch (error) {
      writeIdentityError(res, error)
    }
    return
  }

  if (req.method !== 'POST') {
    req.resume()
    sendJson(res, 405, { error: 'method_not_allowed' })
    return
  }
  try {
    await readJson(req, { allowEmpty: true })
  } catch (error) {
    if (error instanceof BodyError) {
      writeIdentityError(res, application.identity.malformedAccountRequest())
      return
    }
    throw error
  }
  const current = application.identity.currentStudent(cookieHeader(req))
  const ended = await application.identity.endGuest(cookieHeader(req))
  const clear = ended || current === null || current.isGuest
  sendJson(
    res,
    200,
    { ok: true },
    clear
      ? [
          application.identity.clearSessionCookie(secure),
          clearCookie(OAUTH_STATE_COOKIE, secure),
          clearCookie(OAUTH_PENDING_COOKIE, secure),
        ]
      : undefined,
  )
}

async function dispatchAccount(
  application: App,
  pathname: string,
  req: IncomingMessage,
  res: ServerResponse,
  trustProxyHops: number,
): Promise<void> {
  if (pathname === '/api/me') {
    req.resume()
    if (req.method !== 'GET') {
      sendJson(res, 405, { error: 'method_not_allowed' })
      return
    }
    try {
      sendJson(res, 200, application.identity.requireStudent(cookieHeader(req)))
    } catch (error) {
      writeIdentityError(res, error)
    }
    return
  }

  if (pathname === '/api/logout') {
    req.resume()
    if (req.method !== 'POST') {
      sendJson(res, 405, { error: 'method_not_allowed' })
      return
    }
    application.identity.logout(cookieHeader(req))
    const secure = requestIsSecure(req, trustProxyHops)
    sendJson(res, 200, { ok: true }, [
      application.identity.clearSessionCookie(secure),
      clearCookie(OAUTH_STATE_COOKIE, secure),
      clearCookie(OAUTH_PENDING_COOKIE, secure),
    ])
    return
  }

  if (req.method !== 'POST') {
    req.resume()
    sendJson(res, 405, { error: 'method_not_allowed' })
    return
  }

  const body = await readAccountBody(application, req, res)
  if (body === undefined) return

  try {
    const client = { ip: clientAddress(req, trustProxyHops), secure: requestIsSecure(req, trustProxyHops) }
    const result =
      pathname === '/api/signup'
        ? await application.identity.signup(body, cookieHeader(req), client)
        : await application.identity.login(body, cookieHeader(req), client)
    sendJson(res, pathname === '/api/signup' ? 201 : 200, result.student, result.setCookie)
  } catch (error) {
    writeIdentityError(res, error)
  }
}

async function dispatchPasswordReset(
  application: App,
  pathname: string,
  req: IncomingMessage,
  res: ServerResponse,
  trustProxyHops: number,
): Promise<void> {
  if (req.method !== 'POST') {
    req.resume()
    sendJson(res, 405, { error: 'method_not_allowed' })
    return
  }

  const body = await readAccountBody(application, req, res)
  if (body === undefined) return

  try {
    const client = { ip: clientAddress(req, trustProxyHops), secure: requestIsSecure(req, trustProxyHops) }
    if (pathname === '/api/forgot-password') {
      const result = await application.passwordReset.requestReset(body, client)
      sendJson(res, 200, result)
      return
    }
    const result = await application.passwordReset.completeReset(body, client)
    const secure = requestIsSecure(req, trustProxyHops)
    sendJson(res, 200, result, [
      application.identity.clearSessionCookie(secure),
      clearCookie(OAUTH_STATE_COOKIE, secure),
      clearCookie(OAUTH_PENDING_COOKIE, secure),
    ])
  } catch (error) {
    writeIdentityError(res, error)
  }
}

async function readAccountBody(
  application: App,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<unknown> {
  try {
    return await readJson(req)
  } catch (error) {
    if (error instanceof BodyError) {
      writeIdentityError(res, application.identity.malformedAccountRequest())
      return undefined
    }
    throw error
  }
}

function oauthRateLimited(application: App, ip: string, res: ServerResponse): boolean {
  const decision = application.rateLimits.beginOAuth(ip)
  if (!decision.limited) return false
  writeIdentityError(
    res,
    new IdentityError(429, 'rate_limited', {}, rateLimitMessage(decision.retryAfterSeconds), decision.retryAfterSeconds),
  )
  return true
}

function writeIdentityError(res: ServerResponse, error: unknown): void {
  if (!(error instanceof IdentityError)) throw error
  if (error.retryAfterSeconds !== null) {
    res.setHeader('Retry-After', String(error.retryAfterSeconds))
  }
  sendJson(res, error.status, {
    error: error.code,
    errors: error.errors,
    message: error.message,
  })
}

function callerStudentId(application: App, req: IncomingMessage): string | null {
  return application.identity.currentStudent(cookieHeader(req))?.id ?? null
}

function cookieHeader(req: IncomingMessage): string | undefined {
  const value = req.headers.cookie
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

async function createSession(application: App, req: IncomingMessage, res: ServerResponse): Promise<void> {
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
      studentId: callerStudentId(application, req),
      mode: created.mode,
      moduleId: created.moduleId,
      taskId: created.taskId,
    }
    if (created.id !== undefined && created.capability !== undefined) {
      context.id = created.id
      context.capability = created.capability
    }
    const session = application.planning.startFocusSession(created.durationSeconds, context)
    sendJson(res, 201, session)
  } catch (error) {
    writeSessionError(res, error)
  }
}

function listSessions(application: App, req: IncomingMessage, res: ServerResponse): void {
  req.resume()
  const range = readRange(req)
  if (range === null) {
    sendJson(res, 400, { error: 'invalid_query' })
    return
  }
  const studentId = callerStudentId(application, req)
  if (studentId === null) {
    sendJson(res, 200, { sessions: [] })
    return
  }
  sendJson(res, 200, { sessions: application.planning.listFocusSessions(range, studentId) })
}

function sessionContext(application: App, req: IncomingMessage): FocusSessionContext {
  const context: FocusSessionContext = { studentId: callerStudentId(application, req) }
  const capability = readCapability(req)
  if (capability !== undefined) context.capability = capability
  return context
}

async function stopSession(application: App, id: string, req: IncomingMessage, res: ServerResponse): Promise<void> {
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
    const context = sessionContext(application, req)
    const claimed = readClaimedDuration(body)
    if (claimed !== undefined) context.durationSeconds = claimed
    const leftAt = readLeftAt(body)
    if (leftAt) context.leftAt = leftAt
    const generation = readResumeGeneration(body)
    if (generation !== undefined) context.resumeGeneration = generation
    const pageId = readPageId(body, 'pageId')
    if (pageId) context.pageId = pageId
    const stopped = application.planning.endFocusSession(id, context)
    sendJson(res, 200, stopped)
  } catch (error) {
    writeSessionError(res, error)
  }
}

async function continueSession(application: App, id: string, req: IncomingMessage, res: ServerResponse): Promise<void> {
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
    const context = sessionContext(application, req)
    const claimed = readClaimedDuration(body)
    if (claimed !== undefined) context.durationSeconds = claimed
    const pageId = readPageId(body, 'pageId')
    if (pageId) context.pageId = pageId
    const previousPageId = readPageId(body, 'previousPageId')
    if (previousPageId) context.previousPageId = previousPageId
    const session = application.planning.continueFocusSession(id, context)
    sendJson(res, 200, session)
  } catch (error) {
    writeSessionError(res, error)
  }
}

function readSession(application: App, id: string, req: IncomingMessage, res: ServerResponse): void {
  try {
    const session = application.planning.getFocusSession(id, sessionContext(application, req))
    sendJson(res, 200, session)
  } catch (error) {
    writeSessionError(res, error)
  }
}

function writeSessionError(res: ServerResponse, error: unknown): void {
  if (!(error instanceof FocusSessionError)) {
    throw error
  }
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
  if (durationSeconds === null || body === null || typeof body !== 'object' || Array.isArray(body)) return null
  const record = body as Record<string, unknown>
  let mode: FocusSessionMode = 'work'
  if (Object.hasOwn(record, 'mode')) {
    if (!isFocusSessionMode(record.mode)) return null
    mode = record.mode
  }
  const link = readStudyLink(record)
  if (!link.ok) return null
  const hasId = Object.hasOwn(record, 'id')
  const hasCapability = Object.hasOwn(record, 'capability')
  if (hasId !== hasCapability) return null
  if (!hasId) return { durationSeconds, mode, moduleId: link.link.moduleId, taskId: link.link.taskId }
  if (typeof record.id !== 'string' || typeof record.capability !== 'string') return null
  return {
    durationSeconds,
    mode,
    id: record.id,
    capability: record.capability,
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
  if (body === null || typeof body !== 'object' || Array.isArray(body)) return undefined
  if (!Object.hasOwn(body, key)) return undefined
  const value = (body as Record<string, unknown>)[key]
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) {
    return undefined
  }
  return value
}

function readResumeGeneration(body: unknown): number | undefined {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) return undefined
  if (!Object.hasOwn(body, 'resumeGeneration')) return undefined
  const value = (body as { resumeGeneration: unknown }).resumeGeneration
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) return undefined
  return value
}

function readLeftAt(body: unknown): Date | undefined {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) return undefined
  if (!Object.hasOwn(body, 'leftAt')) return undefined
  const value = (body as { leftAt: unknown }).leftAt
  if (typeof value !== 'string') return undefined
  const parsed = Date.parse(value)
  if (!Number.isFinite(parsed)) return undefined
  return new Date(parsed)
}

function readClaimedDuration(body: unknown): number | undefined {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) return undefined
  if (!Object.hasOwn(body, 'durationSeconds')) return undefined
  const value = (body as { durationSeconds: unknown }).durationSeconds
  if (typeof value !== 'number' || !Number.isInteger(value)) return undefined
  return value
}

function readDuration(body: unknown): number | null {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    return null
  }
  if (!Object.hasOwn(body, 'durationSeconds')) {
    return null
  }
  const value = (body as { durationSeconds: unknown }).durationSeconds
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
  let url: URL
  try {
    url = new URL(req.url ?? '/', 'http://127.0.0.1')
  } catch {
    return null
  }
  const values = url.searchParams.getAll('range')
  const range = values.length === 1 ? values[0] : undefined
  if (range === 'week' || range === 'month') return range
  return null
}

function readJson(req: IncomingMessage, options?: { allowEmpty?: boolean }): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    let failed = false

    req.on('data', (chunk: Buffer) => {
      if (failed) {
        return
      }
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        failed = true
        reject(new BodyError('too_large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })

    req.on('end', () => {
      if (failed) {
        return
      }
      failed = true
      const raw = Buffer.concat(chunks).toString('utf8').trim()
      if (raw.length === 0) {
        if (options?.allowEmpty) {
          resolve(null)
          return
        }
        reject(new BodyError('empty'))
        return
      }
      try {
        resolve(JSON.parse(raw) as unknown)
      } catch {
        reject(new BodyError('invalid_json'))
      }
    })

    req.on('error', () => {
      if (failed) {
        return
      }
      failed = true
      reject(new BodyError('invalid_json'))
    })
  })
}

function pathnameOf(req: IncomingMessage): string | null {
  try {
    return new URL(req.url ?? '/', 'http://127.0.0.1').pathname
  } catch {
    return null
  }
}

function decodeId(raw: string | undefined): string | null {
  if (raw === undefined || raw.length === 0) {
    return null
  }
  try {
    return decodeURIComponent(raw)
  } catch {
    return null
  }
}

function writeCors(res: ServerResponse): void {
  res.setHeader('Access-Control-Allow-Origin', ALLOWED_ORIGIN)
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Focus-Capability')
}

function sendBytes(res: ServerResponse, status: number, bytes: Buffer, headers: Record<string, string>): void {
  writeCors(res)
  res.writeHead(status, {
    ...headers,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, no-store',
    'Content-Length': bytes.length,
  })
  res.end(bytes)
}

function sendJson(res: ServerResponse, status: number, body: unknown, setCookie?: string | string[]): void {
  const payload = JSON.stringify(body)
  writeCors(res)
  if (setCookie !== undefined) res.setHeader('Set-Cookie', setCookie)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(payload),
  })
  res.end(payload)
}
