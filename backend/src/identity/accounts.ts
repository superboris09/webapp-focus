import { randomBytes, randomUUID } from 'node:crypto'

import { UniqueConstraintError } from '../storage/errors.js'
import { rateLimitMessage } from './auth-limits.js'
import { unlimitedAuthRateLimiter, type AuthRateLimiter } from './auth-rate-limit.js'
import {
  SESSION_COOKIE,
  clearCookie,
  readCookie,
  serializeCookie,
  serializeSessionCookie,
  tokenHash,
} from './cookies.js'
import { INVALID_MESSAGE, parseLogin, parseSignup, type SignupInput } from './fields.js'
import { GUEST_IDLE_MS, GUEST_TOUCH_MS, GUEST_TTL_MS, GUEST_USERNAME_PREFIX } from './guest.js'
import { hashPassword, verifyPassword } from './passwords.js'
import type { AccountRecord, AccountRepository, SessionRepository } from './repository.js'

const SESSION_MAX_AGE_SECONDS = 14 * 24 * 60 * 60
const LOGIN_FAILED = 'The username or password does not match an account.'
const SIGN_IN = 'Sign in to continue.'

export type StudentView = {
  id: string
  username: string
  email: string
  isGuest: boolean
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

export type IdentityOptions = {
  now?: () => number
  removeGuestFiles?: (studentId: string) => Promise<void>
}

export type IdentityService = {
  signup(body: unknown, cookieHeader?: string, client?: AuthClient): Promise<AuthResult>
  login(body: unknown, cookieHeader?: string, client?: AuthClient): Promise<AuthResult>
  logout(cookieHeader: string | undefined): void
  currentStudent(cookieHeader: string | undefined): StudentView | null
  requireStudent(cookieHeader: string | undefined): StudentView
  clearSessionCookie(secure?: boolean): string
  malformedAccountRequest(): IdentityError
  issueSession(accountId: string, cookieHeader: string | undefined, secure?: boolean): AuthResult
  startGuest(cookieHeader: string | undefined, client?: AuthClient): Promise<AuthResult>
  endGuest(cookieHeader: string | undefined): Promise<boolean>
  purgeExpiredGuests(): Promise<number>
  purgeGuestAccount(accountId: string): Promise<boolean>
}

/**
 * Signup, login, and the session cookie. Passwords stay scrypt hashes.
 * This module does not talk to the database; the repositories do.
 */
export function createIdentity(
  accounts: AccountRepository,
  sessions: SessionRepository,
  limits: AuthRateLimiter = unlimitedAuthRateLimiter,
  options: IdentityOptions = {},
): IdentityService {
  const now = options.now ?? Date.now
  const removeGuestFiles = options.removeGuestFiles ?? (async () => undefined)
  return {
    signup(body, cookieHeader, client) {
      return signup(accounts, sessions, limits, body, cookieHeader, client)
    },
    login(body, cookieHeader, client) {
      return login(accounts, sessions, limits, body, cookieHeader, client, now)
    },
    logout(cookieHeader) {
      logout(sessions, cookieHeader)
    },
    currentStudent(cookieHeader) {
      return currentStudent(accounts, sessions, cookieHeader, now)
    },
    requireStudent(cookieHeader) {
      return requireStudent(accounts, sessions, cookieHeader, now)
    },
    clearSessionCookie(secure) {
      return clearSessionCookie(secure === true)
    },
    malformedAccountRequest,
    issueSession(accountId, cookieHeader, secure) {
      return issueSession(accounts, sessions, accountId, cookieHeader, secure === true, now)
    },
    startGuest(cookieHeader, client) {
      return startGuest(accounts, sessions, limits, cookieHeader, client, now, removeGuestFiles)
    },
    endGuest(cookieHeader) {
      return endGuest(accounts, sessions, cookieHeader, removeGuestFiles)
    },
    purgeExpiredGuests() {
      return purgeExpiredGuests(accounts, now, removeGuestFiles)
    },
    purgeGuestAccount(accountId) {
      return purgeGuestAccount(accounts, accountId, removeGuestFiles)
    },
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
      emailVerified: false,
      passwordHash,
      createdAt: new Date().toISOString(),
      isGuest: false,
      lastActiveAt: null,
      expiresAt: null,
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
    return {
      student: toView(student),
      setCookie: openSession(sessions, student.id, cookieHeader, secure, Date.now, false),
    }
  })
}

async function login(
  accounts: AccountRepository,
  sessions: SessionRepository,
  limits: AuthRateLimiter,
  body: unknown,
  cookieHeader?: string,
  client?: AuthClient,
  now: () => number = Date.now,
): Promise<AuthResult> {
  const parsed = parseLogin(body)
  if (!parsed.ok) throw new IdentityError(400, 'invalid', parsed.errors, INVALID_MESSAGE)

  // A body that fails the field checks is not a password guess, so it was not counted.
  const ip = clientIp(client)
  const decision = limits.beginLogin(parsed.value.usernameKey, ip)
  if (decision.limited) throw tooManyAttempts(decision.retryAfterSeconds)

  const student = accounts.findByUsernameKey(parsed.value.usernameKey)
  const hash = student && !student.isGuest ? student.passwordHash : await dummyPasswordHash
  const matches = await verifyPassword(parsed.value.password, hash)
  if (!student || student.isGuest || !matches) {
    throw new IdentityError(401, 'invalid', {}, LOGIN_FAILED)
  }

  limits.recordLoginSuccess(parsed.value.usernameKey, ip)
  return {
    student: toView(student),
    setCookie: openSession(sessions, student.id, cookieHeader, client?.secure === true, now, false),
  }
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
  now: () => number = Date.now,
): StudentView | null {
  const token = readSessionToken(cookieHeader)
  if (!token) return null
  const key = tokenKey(token)
  const session = sessions.findByTokenHash(key)
  if (!session) return null
  if (Date.parse(session.expiresAt) <= now()) {
    sessions.deleteByTokenHash(key)
    return null
  }
  const student = accounts.findById(session.accountId)
  if (!student) {
    sessions.deleteByTokenHash(key)
    return null
  }
  if (student.isGuest && guestExpired(student, now())) {
    sessions.deleteByTokenHash(key)
    return null
  }
  if (student.isGuest) touchGuestIfNeeded(accounts, student, now())
  return toView(student)
}

function requireStudent(
  accounts: AccountRepository,
  sessions: SessionRepository,
  cookieHeader: string | undefined,
  now: () => number = Date.now,
): StudentView {
  const student = currentStudent(accounts, sessions, cookieHeader, now)
  if (!student) throw new IdentityError(401, 'unauthenticated', {}, SIGN_IN)
  return student
}

function issueSession(
  accounts: AccountRepository,
  sessions: SessionRepository,
  accountId: string,
  cookieHeader: string | undefined,
  secure: boolean,
  now: () => number = Date.now,
): AuthResult {
  const student = accounts.findById(accountId)
  if (!student || student.isGuest) throw new IdentityError(401, 'unauthenticated', {}, SIGN_IN)
  return {
    student: toView(student),
    setCookie: openSession(sessions, student.id, cookieHeader, secure, now, false),
  }
}

function clearSessionCookie(secure: boolean): string {
  return clearCookie(SESSION_COOKIE, secure)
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
    isGuest: false,
  }
  if (currentStudent(accounts, sessions, cookieHeader)) return { student }
  return { student, setCookie: serializeCookie(SESSION_COOKIE, randomBytes(32).toString('base64url'), SESSION_MAX_AGE_SECONDS, secure) }
}

function openSession(
  sessions: SessionRepository,
  studentId: string,
  cookieHeader: string | undefined,
  secure: boolean,
  now: () => number,
  guest: boolean,
  guestExpiresAt?: string,
): string {
  const previous = readCookie(cookieHeader, SESSION_COOKIE)
  const token = randomBytes(32).toString('base64url')
  const created = new Date(now())
  const expiresAt = guest
    ? (guestExpiresAt ?? new Date(created.getTime() + GUEST_TTL_MS).toISOString())
    : new Date(created.getTime() + SESSION_MAX_AGE_SECONDS * 1000).toISOString()
  sessions.transaction(() => {
    if (previous) sessions.deleteByTokenHash(tokenKey(previous))
    sessions.insert({
      tokenHash: tokenHash(token),
      accountId: studentId,
      expiresAt,
      createdAt: created.toISOString(),
    })
  })
  return guest
    ? serializeSessionCookie(SESSION_COOKIE, token, secure)
    : serializeCookie(SESSION_COOKIE, token, SESSION_MAX_AGE_SECONDS, secure)
}

function conflictFromUnique(accounts: AccountRepository, input: SignupInput): IdentityError {
  if (accounts.findByUsernameKey(input.usernameKey)) return usernameTakenError()
  throw new Error('unique constraint failed without a matching account')
}

function readSessionToken(cookieHeader: string | undefined): string | null {
  return readCookie(cookieHeader, SESSION_COOKIE)
}

function tokenKey(token: string): string {
  return tokenHash(token)
}

function toView(student: AccountRecord): StudentView {
  return {
    id: student.id,
    username: student.username,
    email: student.email,
    isGuest: student.isGuest,
  }
}

async function startGuest(
  accounts: AccountRepository,
  sessions: SessionRepository,
  limits: AuthRateLimiter,
  cookieHeader: string | undefined,
  client: AuthClient | undefined,
  now: () => number,
  removeGuestFiles: (studentId: string) => Promise<void>,
): Promise<AuthResult> {
  const decision = limits.beginGuest(clientIp(client))
  if (decision.limited) throw tooManyAttempts(decision.retryAfterSeconds)

  await purgeExpiredGuests(accounts, now, removeGuestFiles)

  const current = accountForCookie(accounts, sessions, cookieHeader)
  if (current?.isGuest) {
    await purgeGuestAccount(accounts, current.id, removeGuestFiles)
  }

  const createdAt = new Date(now()).toISOString()
  const expiresAt = new Date(now() + GUEST_TTL_MS).toISOString()
  const passwordHash = 'guest$disabled'
  const id = randomUUID()
  const username = uniqueGuestUsername(accounts)
  const student: AccountRecord = {
    id,
    username,
    usernameKey: username.toLowerCase(),
    email: `${username}@guest.invalid`,
    emailKey: null,
    emailVerified: false,
    passwordHash,
    createdAt,
    isGuest: true,
    lastActiveAt: createdAt,
    expiresAt,
  }
  accounts.insert(student)
  return {
    student: toView(student),
    setCookie: openSession(sessions, student.id, cookieHeader, client?.secure === true, now, true, expiresAt),
  }
}

async function endGuest(
  accounts: AccountRepository,
  sessions: SessionRepository,
  cookieHeader: string | undefined,
  removeGuestFiles: (studentId: string) => Promise<void>,
): Promise<boolean> {
  const account = accountForCookie(accounts, sessions, cookieHeader)
  if (!account?.isGuest) return false
  const token = readSessionToken(cookieHeader)
  if (token) sessions.deleteByTokenHash(tokenKey(token))
  return purgeGuestAccount(accounts, account.id, removeGuestFiles)
}

async function purgeExpiredGuests(
  accounts: AccountRepository,
  now: () => number,
  removeGuestFiles: (studentId: string) => Promise<void>,
): Promise<number> {
  const at = now()
  let removed = 0
  for (const guest of accounts.findGuests()) {
    if (!guestExpired(guest, at)) continue
    if (await purgeGuestAccount(accounts, guest.id, removeGuestFiles)) removed += 1
  }
  return removed
}

async function purgeGuestAccount(
  accounts: AccountRepository,
  accountId: string,
  removeGuestFiles: (studentId: string) => Promise<void>,
): Promise<boolean> {
  const account = accounts.findById(accountId)
  if (!account?.isGuest) return false
  await removeGuestFiles(account.id)
  return accounts.transaction(() => accounts.deleteIfGuest(account.id))
}

function accountForCookie(
  accounts: AccountRepository,
  sessions: SessionRepository,
  cookieHeader: string | undefined,
): AccountRecord | null {
  const token = readSessionToken(cookieHeader)
  if (!token) return null
  const session = sessions.findByTokenHash(tokenKey(token))
  if (!session) return null
  return accounts.findById(session.accountId)
}

function guestExpired(account: AccountRecord, at: number): boolean {
  if (!account.isGuest) return false
  if (account.expiresAt && Date.parse(account.expiresAt) <= at) return true
  const lastActive = Date.parse(account.lastActiveAt ?? account.createdAt)
  if (!Number.isFinite(lastActive)) return true
  return lastActive + GUEST_IDLE_MS <= at
}

function touchGuestIfNeeded(accounts: AccountRepository, account: AccountRecord, at: number): void {
  const lastActive = Date.parse(account.lastActiveAt ?? account.createdAt)
  if (Number.isFinite(lastActive) && at - lastActive < GUEST_TOUCH_MS) return
  accounts.touchGuest(account.id, new Date(at).toISOString())
}

function uniqueGuestUsername(accounts: AccountRepository): string {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const username = `${GUEST_USERNAME_PREFIX}${randomBytes(10).toString('hex')}`
    if (!accounts.findByUsernameKey(username)) return username
  }
  throw new Error('could not allocate a guest username')
}
