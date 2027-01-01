import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'

import { handleAccountExportRequest } from '../account-export/index.js'
import type { App } from '../app.js'
import {
  authenticatedStudent,
  callerStudentId,
  handleAccountRequest,
  handleGuestRequest,
  handleOAuthRequest,
  handlePasswordResetRequest,
} from '../identity/http.js'
import { handleFocusSessionRequest } from '../planning/focus-http.js'
import { pathnameOf } from './request.js'
import { applySecurityHeaders } from './security-headers.js'

const ALLOWED_ORIGIN = 'http://127.0.0.1:5173'

/**
 * JSON HTTP API in the same process as the domain modules.
 * Account sessions are an httpOnly cookie resolved by identity.
 * Domain route handlers live in each module's own `http.ts` / `*-http.ts`.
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

  if (
    pathname === '/api/signup' ||
    pathname === '/api/login' ||
    pathname === '/api/logout' ||
    pathname === '/api/me'
  ) {
    await handleAccountRequest(application, pathname, req, res, trustProxyHops, sendJson)
    return
  }

  if (pathname === '/api/forgot-password' || pathname === '/api/reset-password') {
    await handlePasswordResetRequest(application, pathname, req, res, trustProxyHops, sendJson)
    return
  }

  if (pathname === '/api/auth/guest' || pathname === '/api/auth/guest/end') {
    await handleGuestRequest(application, pathname, req, res, trustProxyHops, sendJson)
    return
  }

  if (pathname === '/api/auth/providers' || pathname.startsWith('/api/auth/')) {
    await handleOAuthRequest(application, pathname, req, res, trustProxyHops, sendJson, sendRedirect)
    return
  }

  if (pathname === '/api/focus-sessions' || pathname.startsWith('/api/focus-sessions/')) {
    const studentId = callerStudentId(application.identity, req)
    const handled = await handleFocusSessionRequest(application.planning, pathname, req, res, studentId, sendJson)
    if (handled) return
  }

  if (pathname === '/api/transition-warnings') {
    const studentId = await authenticatedStudent(application.identity, req, res, sendJson)
    if (studentId === null) return
    await application.transitionWarnings.handleRequest(req, res, studentId, sendJson)
    return
  }

  if (pathname === '/api/weekly-reflection') {
    const studentId = await authenticatedStudent(application.identity, req, res, sendJson)
    if (studentId === null) return
    await application.reflection.handleRequest(req, res, studentId, sendJson)
    return
  }

  if (pathname === '/api/check-ins') {
    const studentId = await authenticatedStudent(application.identity, req, res, sendJson)
    if (studentId === null) return
    await application.checkIn.handleRequest(req, res, studentId, sendJson)
    return
  }

  if (pathname === '/api/performance') {
    const studentId = await authenticatedStudent(application.identity, req, res, sendJson)
    if (studentId === null) return
    await application.performance.handleRequest(req, res, studentId, sendJson)
    return
  }

  if (pathname === '/api/brain-dump' || pathname.startsWith('/api/brain-dump/')) {
    const studentId = await authenticatedStudent(application.identity, req, res, sendJson)
    if (studentId === null) return
    await application.brainDump.handleRequest(req, res, studentId, sendJson)
    return
  }

  if (pathname.startsWith('/api/share/n/')) {
    await application.notes.handlePublicShare(req, res, sendJson, sendBytes)
    return
  }

  if (pathname === '/api/notes/study-week' || pathname === '/api/notes/study-sessions/heartbeat') {
    const studentId = await authenticatedStudent(application.identity, req, res, sendJson)
    if (studentId === null) return
    await application.planning.handleStudyRequest(
      req,
      res,
      studentId,
      async (documentId) => (await application.notes.getDocument(studentId, documentId)) !== null,
      sendJson,
    )
    return
  }

  if (pathname.startsWith('/api/notes/')) {
    const studentId = await authenticatedStudent(application.identity, req, res, sendJson)
    if (studentId === null) return
    await application.notes.handleRequest(req, res, studentId, sendJson, sendBytes)
    return
  }

  if (pathname === '/api/study-modules' || pathname.startsWith('/api/study-modules/')) {
    const studentId = await authenticatedStudent(application.identity, req, res, sendJson)
    if (studentId === null) return
    await application.studyModules.handleRequest(req, res, studentId, sendJson)
    return
  }

  if (pathname === '/api/planning-settings') {
    const studentId = await authenticatedStudent(application.identity, req, res, sendJson)
    if (studentId === null) return
    await application.planningSettings.handleRequest(req, res, studentId, sendJson)
    return
  }

  if (pathname === '/api/learning-activity') {
    const studentId = await authenticatedStudent(application.identity, req, res, sendJson)
    if (studentId === null) return
    await application.learningActivity.handleRequest(req, res, studentId, sendJson)
    return
  }

  if (pathname === '/api/study-organizer') {
    const studentId = await authenticatedStudent(application.identity, req, res, sendJson)
    if (studentId === null) return
    await application.studyOrganizer.handleRequest(req, res, studentId, sendJson)
    return
  }

  if (pathname === '/api/flashcards/workspace') {
    const studentId = await authenticatedStudent(application.identity, req, res, sendJson)
    if (studentId === null) return
    await application.flashcards.handleRequest(req, res, studentId, sendJson)
    return
  }

  if (pathname === '/api/account/export') {
    await handleAccountExportRequest(
      application.identity,
      application.accountExport,
      req,
      res,
      sendJson,
      sendBytes,
    )
    return
  }

  req.resume()
  sendJson(res, 404, { error: 'not_found' })
}

function writeCors(res: ServerResponse): void {
  res.setHeader('Access-Control-Allow-Origin', ALLOWED_ORIGIN)
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Focus-Capability')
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
