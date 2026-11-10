import { createHash, randomBytes, randomUUID } from 'node:crypto'

import { INVALID_MESSAGE, parseLogin, parseSignup } from './fields.js'
import { hashPassword, verifyPassword } from './passwords.js'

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
  setCookie: string
}

export type AccountErrorCode = 'invalid' | 'unauthenticated'

type StudentRecord = {
  id: string
  username: string
  email: string
  passwordHash: string
}

type SessionRecord = {
  studentId: string
  expiresAt: number
}

/**
 * Process-local accounts. A restart drops every student and every session.
 * There is no database in this slice.
 */
const studentsById = new Map<string, StudentRecord>()
const idByEmail = new Map<string, string>()
const idByUsername = new Map<string, string>()
const sessions = new Map<string, SessionRecord>()

const dummyPasswordHash = hashPassword('not-a-student-password')

export class IdentityError extends Error {
  readonly errors: Record<string, string>

  constructor(
    readonly status: 400 | 401 | 409,
    readonly code: AccountErrorCode,
    errors: Record<string, string>,
    message: string,
  ) {
    super(message)
    this.name = 'IdentityError'
    this.errors = { ...errors }
  }
}

export function malformedAccountRequest(): IdentityError {
  return new IdentityError(400, 'invalid', {}, INVALID_MESSAGE)
}

export async function signup(body: unknown, cookieHeader?: string): Promise<AuthResult> {
  const parsed = parseSignup(body)
  if (!parsed.ok) throw new IdentityError(400, 'invalid', parsed.errors, INVALID_MESSAGE)

  const passwordHash = await hashPassword(parsed.value.password)
  const errors: Record<string, string> = {}
  if (idByUsername.has(parsed.value.usernameKey)) {
    errors.username = 'That username is already taken.'
  }
  if (idByEmail.has(parsed.value.emailKey)) {
    errors.email = 'An account with that email already exists.'
  }
  if (Object.keys(errors).length > 0) {
    throw new IdentityError(409, 'invalid', errors, INVALID_MESSAGE)
  }

  const student: StudentRecord = {
    id: randomUUID(),
    username: parsed.value.username,
    email: parsed.value.email,
    passwordHash,
  }
  studentsById.set(student.id, student)
  idByUsername.set(parsed.value.usernameKey, student.id)
  idByEmail.set(parsed.value.emailKey, student.id)

  return { student: toView(student), setCookie: openSession(student.id, cookieHeader) }
}

export async function login(body: unknown, cookieHeader?: string): Promise<AuthResult> {
  const parsed = parseLogin(body)
  if (!parsed.ok) throw new IdentityError(400, 'invalid', parsed.errors, INVALID_MESSAGE)

  const studentId = idByEmail.get(parsed.value.emailKey)
  const student = studentId ? studentsById.get(studentId) : undefined
  const hash = student?.passwordHash ?? (await dummyPasswordHash)
  const matches = await verifyPassword(parsed.value.password, hash)
  if (!student || !matches) {
    throw new IdentityError(401, 'invalid', {}, LOGIN_FAILED)
  }

  return { student: toView(student), setCookie: openSession(student.id, cookieHeader) }
}

export function logout(cookieHeader: string | undefined): void {
  const token = readSessionToken(cookieHeader)
  if (!token) return
  sessions.delete(tokenKey(token))
}

export function currentStudent(cookieHeader: string | undefined): StudentView | null {
  const token = readSessionToken(cookieHeader)
  if (!token) return null
  const key = tokenKey(token)
  const session = sessions.get(key)
  if (!session) return null
  if (session.expiresAt <= Date.now()) {
    sessions.delete(key)
    return null
  }
  const student = studentsById.get(session.studentId)
  if (!student) {
    sessions.delete(key)
    return null
  }
  return toView(student)
}

export function requireStudent(cookieHeader: string | undefined): StudentView {
  const student = currentStudent(cookieHeader)
  if (!student) throw new IdentityError(401, 'unauthenticated', {}, SIGN_IN)
  return student
}

export function clearSessionCookie(): string {
  return `${SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT`
}

function openSession(studentId: string, cookieHeader: string | undefined): string {
  const previous = readSessionToken(cookieHeader)
  if (previous) sessions.delete(tokenKey(previous))

  const token = randomBytes(32).toString('base64url')
  sessions.set(tokenKey(token), {
    studentId,
    expiresAt: Date.now() + SESSION_MAX_AGE_SECONDS * 1000,
  })
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_MAX_AGE_SECONDS}`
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

function toView(student: StudentRecord): StudentView {
  return {
    id: student.id,
    username: student.username,
    email: student.email,
  }
}
