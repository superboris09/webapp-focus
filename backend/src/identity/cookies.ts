import { createHash } from 'node:crypto'

export const SESSION_COOKIE = 'session'
export const OAUTH_STATE_COOKIE = 'oauth_state'
export const OAUTH_PENDING_COOKIE = 'oauth_pending'

const TOKEN_SHAPE = /^[A-Za-z0-9_-]{20,128}$/

export function cookieFlags(secure: boolean): string {
  return `HttpOnly; SameSite=Lax; Path=/${secure ? '; Secure' : ''}`
}

export function serializeCookie(name: string, token: string, maxAgeSeconds: number, secure: boolean): string {
  return `${name}=${encodeURIComponent(token)}; ${cookieFlags(secure)}; Max-Age=${maxAgeSeconds}`
}

/** Session cookie with no Max-Age or Expires, so the browser drops it when the session ends. */
export function serializeSessionCookie(name: string, token: string, secure: boolean): string {
  return `${name}=${encodeURIComponent(token)}; ${cookieFlags(secure)}`
}

export function clearCookie(name: string, secure: boolean): string {
  return `${name}=; ${cookieFlags(secure)}; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT`
}

export function readCookie(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader) return null
  for (const part of cookieHeader.split(';')) {
    const trimmed = part.trim()
    const eq = trimmed.indexOf('=')
    if (eq <= 0) continue
    if (trimmed.slice(0, eq) !== name) continue
    let token = trimmed.slice(eq + 1)
    if (!token) return null
    try {
      token = decodeURIComponent(token)
    } catch {
      return null
    }
    if (!TOKEN_SHAPE.test(token)) return null
    return token
  }
  return null
}

export function tokenHash(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}
