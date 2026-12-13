import { createHash, randomBytes, randomUUID } from 'node:crypto'

import { UniqueConstraintError } from '../storage/errors.js'
import { rateLimitMessage } from './auth-limits.js'
import { unlimitedAuthRateLimiter, type AuthRateLimiter } from './auth-rate-limit.js'
import { INVALID_MESSAGE, parseLogin, parseSignup, type SignupInput } from './fields.js'
import { hashPassword, verifyPassword } from './passwords.js'
import type { AccountRecord, AccountRepository, SessionRepository } from './repository.js'

const SESSION_COOKIE = 'session'
const SESSION_MAX_AGE_SECONDS = 14 * 24 * 60 * 60
const LOGIN_FAILED = 'The email or password does not match an account.'
const SIGN_IN = 'Sign in to continue.'

export type StudentView = {
  id: string
  username: string
  email: string
}

export type AuthResult = {
  student: StudentView
  /** Absent when this browser should keep the session cookie it already has. */
  setCookie?: string
}

export type AccountErrorCode = 'invalid' | 'unauthenticated' | 'rate_limited'

export type AuthClient = {
  ip: string
  /** True when the browser connection is HTTPS. Local HTTP stays false. */
  secure?: boolean
}

export class IdentityError extends Error {
  readonly errors: Record<string, string>

  constructor(
    readonly status: 400 | 401 | 409 | 429,
    readonly code: AccountErrorCode,
    errors: Record<string, string>,
    message: string,
    readonly retryAfterSeconds: number | null = null,
  ) {
    super(message)
    this.name = 'IdentityError'
    this.errors = { ...errors }
  }
}

export function malformedAccountRequest(): IdentityError {
  return new IdentityError(400, 'invalid', {}, INVALID_MESSAGE)
}

const dummyPasswordHash = hashPassword('not-a-student-password')

export type IdentityService = {
  signup(body: unknown, cookieHeader?: string, client?: AuthClient): Promise<AuthResult>
  login(body: unknown, cookieHeader?: string, client?: AuthClient): Promise<AuthResult>
  logout(cookieHeader: string | undefined): void
  currentStudent(cookieHeader: string | undefined): StudentView | null
  requireStudent(cookieHeader: string | undefined): StudentView
  clearSessionCookie(secure?: boolean): string
  malformedAccountRequest(): IdentityError
}

/**
 * Signup, login, and the session cookie. Passwords stay scrypt hashes.
 * This module does not talk to the database; the repositories do.
 */
export function createIdentity(
  accounts: AccountRepository,
  sessions: SessionRepository,
  limits: AuthRateLimiter = unlimitedAuthRateLimiter,
): IdentityService {
  return {
    signup(body, cookieHeader, client) {
      return signup(accounts, sessions, limits, body, cookieHeader, client)
    },
    login(body, cookieHeader, client) {
      return login(accounts, sessions, limits, body, cookieHeader, client)
    },
    logout(cookieHeader) {
      logout(sessions, cookieHeader)
    },
    currentStudent(cookieHeader) {
      return currentStudent(accounts, sessions, cookieHeader)
    },
    requireStudent(cookieHeader) {
      return requireStudent(accounts, sessions, cookieHeader)
    },
    clearSessionCookie(secure) {
      return clearSessionCookie(secure === true)
    },
    malformedAccountRequest,
  }
}

async function signup(
  accounts: AccountRepository,
  sessions: SessionRepository,
  limits: AuthRateLimiter,
  body: unknown,
  cookieHeader?: string,
  client?: AuthClient,
): Promise<AuthResult> {
  // Every signup attempt counts, including a body that fails the field checks.
  const decision = limits.beginSignup(clientIp(client))
  if (decision.limited) throw tooManyAttempts(decision.retryAfterSeconds)

  const parsed = parseSignup(body)
  if (!parsed.ok) throw new IdentityError(400, 'invalid', parsed.errors, INVALID_MESSAGE)

  // One scrypt either way, so a taken email does not answer faster or slower
  // than a new one. The reply for a taken email matches a new account.
  const existing = accounts.findByEmailKey(parsed.value.emailKey)
  const usernameTaken = accounts.findByUsernameKey(parsed.value.usernameKey) !== null
  const passwordHash = existing
    ? ''
    : await hashPassword(parsed.value.password)
  if (existing) await verifyPassword(parsed.value.password, existing.passwordHash)
  if (usernameTaken) throw usernameTakenError()

  const secure = client?.secure === true
  if (existing) return decoySignup(accounts, sessions, parsed.value, cookieHeader, secure)

  return accounts.transaction(() => {
    if (accounts.findByEmailKey(parsed.value.emailKey)) {
      return decoySignup(accounts, sessions, parsed.value, cookieHeader, secure)
    }
    if (accounts.findByUsernameKey(parsed.value.usernameKey)) throw usernameTakenError()

    const student: AccountRecord = {
      id: randomUUID(),
      username: parsed.value.username,
      usernameKey: parsed.value.usernameKey,
      email: parsed.value.email,
      emailKey: parsed.value.emailKey,
      passwordHash,
      createdAt: new Date().toISOString(),
    }
    try {
      accounts.insert(student)
    } catch (error) {
      if (error instanceof UniqueConstraintError) {
        if (accounts.findByEmailKey(parsed.value.emailKey)) {
          return decoySignup(accounts, sessions, parsed.value, cookieHeader, secure)
        }
        throw conflictFromUnique(accounts, parsed.value)
      }
      throw error
    }
    return { student: toView(student), setCookie: openSession(sessions, student.id, cookieHeader, secure) }
  })
}

async function login(
  accounts: AccountRepository,
  sessions: SessionRepository,
  limits: AuthRateLimiter,
  body: unknown,
  cookieHeader?: string,
  client?: AuthClient,
): Promise<AuthResult> {
  const parsed = parseLogin(body)
  if (!parsed.ok) throw new IdentityError(400, 'invalid', parsed.errors, INVALID_MESSAGE)

  // A body that fails the field checks is not a password guess, so it was not counted.
  const ip = clientIp(client)
  const decision = limits.beginLogin(parsed.value.emailKey, ip)
  if (decision.limited) throw tooManyAttempts(decision.retryAfterSeconds)

  const student = accounts.findByEmailKey(parsed.value.emailKey)
  const hash = student?.passwordHash ?? (await dummyPasswordHash)
  const matches = await verifyPassword(parsed.value.password, hash)
  if (!student || !matches) {
    throw new IdentityError(401, 'invalid', {}, LOGIN_FAILED)
  }

  limits.recordLoginSuccess(parsed.value.emailKey, ip)
  return { student: toView(student), setCookie: openSession(sessions, student.id, cookieHeader, client?.secure === true) }
}

function tooManyAttempts(retryAfterSeconds: number): IdentityError {
  return new IdentityError(429, 'rate_limited', {}, rateLimitMessage(retryAfterSeconds), retryAfterSeconds)
}

function clientIp(client: AuthClient | undefined): string {
  const ip = client?.ip.trim() ?? ''
  return ip.length > 0 ? ip : 'unknown'
}

function logout(sessions: SessionRepository, cookieHeader: string | undefined): void {
  const token = readSessionToken(cookieHeader)
  if (!token) return
  sessions.deleteByTokenHash(tokenKey(token))
}

function currentStudent(
  accounts: AccountRepository,
  sessions: SessionRepository,
  cookieHeader: string | undefined,
): StudentView | null {
  const token = readSessionToken(cookieHeader)
  if (!token) return null
  const key = tokenKey(token)
  const session = sessions.findByTokenHash(key)
  if (!session) return null
  if (Date.parse(session.expiresAt) <= Date.now()) {
    sessions.deleteByTokenHash(key)
    return null
  }
  const student = accounts.findById(session.accountId)
  if (!student) {
    sessions.deleteByTokenHash(key)
    return null
  }
  return toView(student)
}

function requireStudent(
  accounts: AccountRepository,
  sessions: SessionRepository,
  cookieHeader: string | undefined,
): StudentView {
  const student = currentStudent(accounts, sessions, cookieHeader)
  if (!student) throw new IdentityError(401, 'unauthenticated', {}, SIGN_IN)
  return student
}

function clearSessionCookie(secure: boolean): string {
  return `${SESSION_COOKIE}=; ${cookieFlags(secure)}; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT`
}

function usernameTakenError(): IdentityError {
  return new IdentityError(409, 'invalid', { username: 'That username is already taken.' }, INVALID_MESSAGE)
}

/**
 * Same status and JSON keys as a new account.
 * The cookie is not a session, so it does not open the existing account.
 * A browser that is already signed in keeps that cookie.
 */
function decoySignup(
  accounts: AccountRepository,
  sessions: SessionRepository,
  input: SignupInput,
  cookieHeader: string | undefined,
  secure: boolean,
): AuthResult {
  const student = {
    id: randomUUID(),
    username: input.username,
    email: input.email,
  }
  if (currentStudent(accounts, sessions, cookieHeader)) return { student }
  return { student, setCookie: sessionCookie(randomBytes(32).toString('base64url'), secure) }
}

function openSession(
  sessions: SessionRepository,
  studentId: string,
  cookieHeader: string | undefined,
  secure: boolean,
): string {
  const previous = readSessionToken(cookieHeader)
  const token = randomBytes(32).toString('base64url')
  const now = new Date()
  const expiresAt = new Date(now.getTime() + SESSION_MAX_AGE_SECONDS * 1000).toISOString()
  sessions.transaction(() => {
    if (previous) sessions.deleteByTokenHash(tokenKey(previous))
    sessions.insert({
      tokenHash: tokenKey(token),
      accountId: studentId,
      expiresAt,
      createdAt: now.toISOString(),
    })
  })
  return sessionCookie(token, secure)
}

function sessionCookie(token: string, secure: boolean): string {
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; ${cookieFlags(secure)}; Max-Age=${SESSION_MAX_AGE_SECONDS}`
}

function cookieFlags(secure: boolean): string {
  return `HttpOnly; SameSite=Lax; Path=/${secure ? '; Secure' : ''}`
}

function conflictFromUnique(accounts: AccountRepository, input: SignupInput): IdentityError {
  if (accounts.findByUsernameKey(input.usernameKey)) return usernameTakenError()
  throw new Error('unique constraint failed without a matching account')
}

function readSessionToken(cookieHeader: string | undefined): string | null {
  if (!cookieHeader) return null
  for (const part of cookieHeader.split(';')) {
    const trimmed = part.trim()
    const eq = trimmed.indexOf('=')
    if (eq <= 0) continue
    if (trimmed.slice(0, eq) !== SESSION_COOKIE) continue
    let token = trimmed.slice(eq + 1)
    if (!token) return null
    try {
      token = decodeURIComponent(token)
    } catch {
      return null
    }
    if (!/^[A-Za-z0-9_-]{20,128}$/.test(token)) return null
    return token
  }
  return null
}

function tokenKey(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

function toView(student: AccountRecord): StudentView {
  return {
    id: student.id,
    username: student.username,
    email: student.email,
  }
}
