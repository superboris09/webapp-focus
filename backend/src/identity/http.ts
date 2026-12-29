import type { IncomingMessage, ServerResponse } from 'node:http'

import { clientAddress } from '../http/client-address.js'
import {
  BodyError,
  cookieHeader,
  queryParams,
  queryValue,
  readJson,
  type SendJson,
  type SendRedirect,
} from '../http/request.js'
import { requestIsSecure } from '../http/request-security.js'
import { rateLimitMessage } from './auth-limits.js'
import type { AuthRateLimiter } from './auth-rate-limit.js'
import { OAUTH_PENDING_COOKIE, OAUTH_STATE_COOKIE, clearCookie } from './cookies.js'
import { IdentityError, type IdentityService, type OAuthService, type PasswordResetService } from './index.js'

const OAUTH_START = /^\/api\/auth\/(google|facebook)\/start$/
const OAUTH_CALLBACK = /^\/api\/auth\/(google|facebook)\/callback$/

export type IdentityHttpDeps = {
  identity: IdentityService
  passwordReset: PasswordResetService
  oauth: OAuthService
  rateLimits: AuthRateLimiter
}

export function callerStudentId(identity: IdentityService, req: IncomingMessage): string | null {
  return identity.currentStudent(cookieHeader(req))?.id ?? null
}

export async function authenticatedStudent(
  identity: IdentityService,
  req: IncomingMessage,
  res: ServerResponse,
  sendJson: SendJson,
): Promise<string | null> {
  try {
    return identity.requireStudent(cookieHeader(req)).id
  } catch (error) {
    req.resume()
    if (error instanceof IdentityError && error.code === 'unauthenticated') {
      sendJson(res, 401, { error: 'unauthenticated', message: error.message })
      return null
    }
    throw error
  }
}

export async function handleAccountRequest(
  deps: IdentityHttpDeps,
  pathname: string,
  req: IncomingMessage,
  res: ServerResponse,
  trustProxyHops: number,
  sendJson: SendJson,
): Promise<void> {
  if (pathname === '/api/me') {
    req.resume()
    if (req.method !== 'GET') {
      sendJson(res, 405, { error: 'method_not_allowed' })
      return
    }
    try {
      sendJson(res, 200, deps.identity.requireStudent(cookieHeader(req)))
    } catch (error) {
      writeIdentityError(res, error, sendJson)
    }
    return
  }

  if (pathname === '/api/logout') {
    req.resume()
    if (req.method !== 'POST') {
      sendJson(res, 405, { error: 'method_not_allowed' })
      return
    }
    deps.identity.logout(cookieHeader(req))
    const secure = requestIsSecure(req, trustProxyHops)
    sendJson(res, 200, { ok: true }, clearAuthCookies(deps.identity, secure))
    return
  }

  if (req.method !== 'POST') {
    req.resume()
    sendJson(res, 405, { error: 'method_not_allowed' })
    return
  }

  const body = await readAccountBody(deps.identity, req, res, sendJson)
  if (body === undefined) return

  try {
    const client = { ip: clientAddress(req, trustProxyHops), secure: requestIsSecure(req, trustProxyHops) }
    const result =
      pathname === '/api/signup'
        ? await deps.identity.signup(body, cookieHeader(req), client)
        : await deps.identity.login(body, cookieHeader(req), client)
    sendJson(res, pathname === '/api/signup' ? 201 : 200, result.student, result.setCookie)
  } catch (error) {
    writeIdentityError(res, error, sendJson)
  }
}

export async function handlePasswordResetRequest(
  deps: IdentityHttpDeps,
  pathname: string,
  req: IncomingMessage,
  res: ServerResponse,
  trustProxyHops: number,
  sendJson: SendJson,
): Promise<void> {
  if (req.method !== 'POST') {
    req.resume()
    sendJson(res, 405, { error: 'method_not_allowed' })
    return
  }

  const body = await readAccountBody(deps.identity, req, res, sendJson)
  if (body === undefined) return

  try {
    const secure = requestIsSecure(req, trustProxyHops)
    const client = { ip: clientAddress(req, trustProxyHops), secure }
    if (pathname === '/api/forgot-password') {
      const result = await deps.passwordReset.requestReset(body, client)
      sendJson(res, 200, result)
      return
    }
    const result = await deps.passwordReset.completeReset(body, client)
    sendJson(res, 200, result, clearAuthCookies(deps.identity, secure))
  } catch (error) {
    writeIdentityError(res, error, sendJson)
  }
}

export async function handleGuestRequest(
  deps: IdentityHttpDeps,
  pathname: string,
  req: IncomingMessage,
  res: ServerResponse,
  trustProxyHops: number,
  sendJson: SendJson,
): Promise<void> {
  if (req.method !== 'POST') {
    req.resume()
    sendJson(res, 405, { error: 'method_not_allowed' })
    return
  }

  try {
    await readJson(req, { allowEmpty: true })
  } catch (error) {
    if (error instanceof BodyError) {
      writeIdentityError(res, deps.identity.malformedAccountRequest(), sendJson)
      return
    }
    throw error
  }

  const secure = requestIsSecure(req, trustProxyHops)
  if (pathname === '/api/auth/guest') {
    const client = { ip: clientAddress(req, trustProxyHops), secure }
    try {
      const result = await deps.identity.startGuest(cookieHeader(req), client)
      sendJson(res, 201, result.student, result.setCookie)
    } catch (error) {
      writeIdentityError(res, error, sendJson)
    }
    return
  }

  const current = deps.identity.currentStudent(cookieHeader(req))
  const ended = await deps.identity.endGuest(cookieHeader(req))
  const clear = ended || current === null || current.isGuest
  sendJson(res, 200, { ok: true }, clear ? clearAuthCookies(deps.identity, secure) : undefined)
}

export async function handleOAuthRequest(
  deps: IdentityHttpDeps,
  pathname: string,
  req: IncomingMessage,
  res: ServerResponse,
  trustProxyHops: number,
  sendJson: SendJson,
  sendRedirect: SendRedirect,
): Promise<void> {
  const client = { ip: clientAddress(req, trustProxyHops), secure: requestIsSecure(req, trustProxyHops) }

  if (pathname === '/api/auth/providers') {
    req.resume()
    if (req.method !== 'GET') {
      sendJson(res, 405, { error: 'method_not_allowed' })
      return
    }
    sendJson(res, 200, deps.oauth.providers())
    return
  }

  if (pathname === '/api/auth/pending') {
    req.resume()
    if (req.method !== 'GET') {
      sendJson(res, 405, { error: 'method_not_allowed' })
      return
    }
    if (oauthRateLimited(deps.rateLimits, client.ip, res, sendJson)) return
    const pending = deps.oauth.pending(cookieHeader(req))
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
    const body = await readAccountBody(deps.identity, req, res, sendJson)
    if (body === undefined) return
    if (oauthRateLimited(deps.rateLimits, client.ip, res, sendJson)) return
    try {
      const result = await deps.oauth.complete(body, cookieHeader(req), client)
      sendJson(res, 201, result.student, result.cookies)
    } catch (error) {
      writeIdentityError(res, error, sendJson)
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
    if (oauthRateLimited(deps.rateLimits, client.ip, res, sendJson)) return
    const provider = startMatch[1] ?? ''
    const next = queryValue(req, 'next')
    const started = deps.oauth.start(provider, next, client)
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
    if (oauthRateLimited(deps.rateLimits, client.ip, res, sendJson)) return
    const provider = callbackMatch[1] ?? ''
    const finished = await deps.oauth.callback(provider, queryParams(req), cookieHeader(req), client)
    sendRedirect(res, finished.location, finished.cookies)
    return
  }

  req.resume()
  sendJson(res, 404, { error: 'not_found' })
}

function clearAuthCookies(identity: IdentityService, secure: boolean): string[] {
  return [
    identity.clearSessionCookie(secure),
    clearCookie(OAUTH_STATE_COOKIE, secure),
    clearCookie(OAUTH_PENDING_COOKIE, secure),
  ]
}

async function readAccountBody(
  identity: IdentityService,
  req: IncomingMessage,
  res: ServerResponse,
  sendJson: SendJson,
): Promise<unknown> {
  try {
    return await readJson(req)
  } catch (error) {
    if (error instanceof BodyError) {
      writeIdentityError(res, identity.malformedAccountRequest(), sendJson)
      return undefined
    }
    throw error
  }
}

function oauthRateLimited(
  rateLimits: AuthRateLimiter,
  ip: string,
  res: ServerResponse,
  sendJson: SendJson,
): boolean {
  const decision = rateLimits.beginOAuth(ip)
  if (!decision.limited) return false
  writeIdentityError(
    res,
    new IdentityError(429, 'rate_limited', {}, rateLimitMessage(decision.retryAfterSeconds), decision.retryAfterSeconds),
    sendJson,
  )
  return true
}

function writeIdentityError(res: ServerResponse, error: unknown, sendJson: SendJson): void {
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
