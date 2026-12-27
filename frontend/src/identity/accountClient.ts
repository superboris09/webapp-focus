import { loginErrors, signupErrors, type AccountInput } from './accountFields'

/**
 * `submitting` means the field shape is acceptable and a request is in flight.
 * `authenticated` means the account service accepted the attempt and set a session.
 * `unavailable` means the service did not answer, so nothing was signed in or created.
 * `limited` means the service asked the student to wait before trying again.
 */
export type AccountState = 'idle' | 'invalid' | 'submitting' | 'unavailable' | 'authenticated' | 'limited'

export type AccountResult = {
  state: AccountState
  errors: Record<string, string>
  message: string
}

export type Student = {
  id: string
  username: string
  email: string
  isGuest?: boolean
}

export const INVALID_MESSAGE = 'Check the highlighted fields.'

export const LOGIN_UNAVAILABLE =
  'The account service is not connected. You were not signed in.'

export const SIGNUP_UNAVAILABLE =
  'The account service is not connected. No account was created, and no confirmation email was sent.'

const LOGIN_REJECTED = 'The username or password does not match an account.'

export const OAUTH_FAILED = 'Could not continue with that sign-in. Try again, or use your username and password.'

export const OAUTH_UNVERIFIED =
  'An unverified account already uses that email. Sign in with your username and password.'

const SIGNUP_REJECTED = 'The account could not be created.'

/** Shown when signup answered like a new account but did not open a session. It does not say whether the email is already in use. */
export const SIGNUP_EXISTING = 'If you already have an account, log in. A new one was not opened.'

const ACCOUNT_TIMEOUT_MS = 15_000

export const idleAccount: AccountResult = { state: 'idle', errors: {}, message: '' }

const LIMITED_FALLBACK = 'Too many attempts. Please try again later.'

/** The existing form alert shows invalid, unavailable, and limited results. */
export function showsAccountAlert(result: AccountResult): boolean {
  return result.state === 'invalid' || result.state === 'unavailable' || result.state === 'limited'
}

export function assessLogin(username: string, password: string): AccountResult {
  const errors = loginErrors(username, password)
  if (Object.keys(errors).length > 0) return { state: 'invalid', errors, message: INVALID_MESSAGE }
  return { state: 'submitting', errors: {}, message: '' }
}

export function assessSignup(input: AccountInput): AccountResult {
  const errors = signupErrors(input)
  if (Object.keys(errors).length > 0) return { state: 'invalid', errors, message: INVALID_MESSAGE }
  return { state: 'submitting', errors: {}, message: '' }
}

/**
 * Same-origin `/api` only. `credentials: 'include'` stores and sends the
 * httpOnly session cookie. The account service does not allow credentialed
 * cross-origin calls, so the browser must stay on the Vite proxy.
 */
const STALE_SESSION = 'Sign in to continue.'

/** A stale signed-out answer and an empty leftover draft do not block the next attempt. */
export function assessLoginAttempt(username: string, password: string, _previous?: AccountResult): AccountResult {
  return assessLogin(username, password)
}

export function requestLogin(username: string, password: string): Promise<AccountResult> {
  const body = { username: username.trim(), password }
  const copy = { unavailable: LOGIN_UNAVAILABLE, rejected: LOGIN_REJECTED }
  return postAccount('/api/login', body, copy).then(async (result) => {
    if (result.state !== 'invalid' || result.message !== STALE_SESSION) return result
    await requestLogout()
    return postAccount('/api/login', body, copy)
  })
}

export async function requestSignup(input: AccountInput): Promise<AccountResult> {
  const created = await postAccount(
    '/api/signup',
    {
      username: input.username.trim(),
      email: input.email.trim(),
      password: input.password,
    },
    { unavailable: SIGNUP_UNAVAILABLE, rejected: SIGNUP_REJECTED },
  )
  if (created.state !== 'authenticated') return created
  const session = await readAccountSession()
  if (session.state === 'out') {
    return { state: 'invalid', errors: {}, message: SIGNUP_EXISTING }
  }
  return created
}

export type AccountSession =
  | { state: 'in'; student: Student }
  | { state: 'out' }
  | { state: 'down' }
  | { state: 'blank' }

/** The signed-in person, a signed-out answer, a response that names nobody, or no answer. */
export async function readAccountSession(): Promise<AccountSession> {
  try {
    const response = await fetch('/api/me', {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(ACCOUNT_TIMEOUT_MS),
    })
    if (response.status === 401) return { state: 'out' }
    if (!response.ok) return { state: 'down' }
    const student = await readStudent(response)
    if (!student) return { state: 'blank' }
    return { state: 'in', student }
  } catch {
    return { state: 'down' }
  }
}

export async function readCurrentStudent(): Promise<Student | null> {
  const session = await readAccountSession()
  return session.state === 'in' ? session.student : null
}

/** `server` is true when the account accepted the logout. A down service still finishes on this device. */
export type OAuthProviders = {
  google: boolean
  facebook: boolean
}

export async function readOAuthProviders(): Promise<OAuthProviders> {
  try {
    const response = await fetch('/api/auth/providers', {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(ACCOUNT_TIMEOUT_MS),
    })
    if (!response.ok) return { google: false, facebook: false }
    const body = await readBody(response)
    if (!body || typeof body !== 'object' || Array.isArray(body)) return { google: false, facebook: false }
    const record = body as Record<string, unknown>
    return { google: record.google === true, facebook: record.facebook === true }
  } catch {
    return { google: false, facebook: false }
  }
}

export type PendingSocial = {
  suggestedUsername: string
  provider: 'google' | 'facebook'
  nextPath: string
}

export async function readPendingSocial(): Promise<PendingSocial | null> {
  try {
    const response = await fetch('/api/auth/pending', {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(ACCOUNT_TIMEOUT_MS),
    })
    if (!response.ok) return null
    const body = await readBody(response)
    if (!body || typeof body !== 'object' || Array.isArray(body)) return null
    const record = body as Record<string, unknown>
    if (typeof record.suggestedUsername !== 'string' || record.suggestedUsername.length === 0) return null
    if (record.provider !== 'google' && record.provider !== 'facebook') return null
    if (typeof record.nextPath !== 'string') return null
    return {
      suggestedUsername: record.suggestedUsername,
      provider: record.provider,
      nextPath: record.nextPath,
    }
  } catch {
    return null
  }
}

export async function requestSocialUsername(username: string): Promise<AccountResult> {
  return postAccount(
    '/api/auth/complete',
    { username: username.trim() },
    { unavailable: SIGNUP_UNAVAILABLE, rejected: SIGNUP_REJECTED },
  )
}

export function oauthStartPath(provider: 'google' | 'facebook', next: string | null): string {
  const query = next ? `?next=${encodeURIComponent(next)}` : ''
  return `/api/auth/${provider}/start${query}`
}

export const FORGOT_UNAVAILABLE = 'The account service is not connected. No reset email was sent.'
export const RESET_UNAVAILABLE = 'The account service is not connected. The password was not changed.'
export const FORGOT_SENT = 'If an account exists for that email, we sent a reset link.'
export const RESET_INVALID = 'This reset link is invalid or has expired.'

export type PasswordResetState = 'idle' | 'invalid' | 'submitting' | 'unavailable' | 'limited' | 'sent' | 'done'

export type PasswordResetResult = {
  state: PasswordResetState
  errors: Record<string, string>
  message: string
}

export const idlePasswordReset: PasswordResetResult = { state: 'idle', errors: {}, message: '' }

export async function requestForgotPassword(email: string, locale: 'en' | 'de'): Promise<PasswordResetResult> {
  return postPasswordReset(
    '/api/forgot-password',
    { email: email.trim(), locale },
    { unavailable: FORGOT_UNAVAILABLE, success: 'sent', successMessage: FORGOT_SENT },
  )
}

export async function requestResetPassword(token: string, password: string): Promise<PasswordResetResult> {
  return postPasswordReset(
    '/api/reset-password',
    { token, password },
    { unavailable: RESET_UNAVAILABLE, success: 'done', successMessage: '' },
  )
}

async function postPasswordReset(
  path: string,
  body: unknown,
  copy: { unavailable: string; success: 'sent' | 'done'; successMessage: string },
): Promise<PasswordResetResult> {
  let response: Response
  try {
    response = await fetch(path, {
      method: 'POST',
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(ACCOUNT_TIMEOUT_MS),
    })
  } catch {
    return { state: 'unavailable', errors: {}, message: copy.unavailable }
  }

  if (response.status === 200) {
    return { state: copy.success, errors: {}, message: copy.successMessage }
  }

  if (response.status === 429) {
    const failure = await readFailure(response)
    return {
      state: 'limited',
      errors: {},
      message: tooManyAttempts(response.headers.get('Retry-After'), failure.message),
    }
  }

  if (response.status === 400) {
    const failure = await readFailure(response)
    return {
      state: 'invalid',
      errors: failure.errors,
      message: failure.message || INVALID_MESSAGE,
    }
  }

  return { state: 'unavailable', errors: {}, message: copy.unavailable }
}

export const GUEST_UNAVAILABLE = 'Guest mode is not available right now. You were not signed in.'

export async function requestGuest(): Promise<AccountResult> {
  return postAccount('/api/auth/guest', {}, { unavailable: GUEST_UNAVAILABLE, rejected: GUEST_UNAVAILABLE })
}

export async function requestEndGuest(): Promise<{ server: boolean }> {
  try {
    const response = await fetch('/api/auth/guest/end', {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: '{}',
      signal: AbortSignal.timeout(ACCOUNT_TIMEOUT_MS),
    })
    return { server: response.ok || response.status === 401 }
  } catch {
    return { server: false }
  }
}

export async function requestLogout(): Promise<{ server: boolean }> {
  try {
    const response = await fetch('/api/logout', {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(ACCOUNT_TIMEOUT_MS),
    })
    return { server: response.ok || response.status === 401 }
  } catch {
    return { server: false }
  }
}

export function reviseAccount(current: AccountResult, errors: Record<string, string>): AccountResult {
  if (current.state === 'submitting' || current.state === 'authenticated' || current.state === 'limited') {
    return current
  }
  if (current.state !== 'invalid' && current.state !== 'unavailable') return current
  if (Object.keys(errors).length === 0) return idleAccount
  return { state: 'invalid', errors, message: INVALID_MESSAGE }
}

type FailureCopy = {
  unavailable: string
  rejected: string
}

async function postAccount(path: string, body: unknown, copy: FailureCopy): Promise<AccountResult> {
  let response: Response
  try {
    response = await fetch(path, {
      method: 'POST',
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(ACCOUNT_TIMEOUT_MS),
    })
  } catch {
    return { state: 'unavailable', errors: {}, message: copy.unavailable }
  }

  if (response.status === 200 || response.status === 201) {
    const student = await readStudent(response)
    if (!student) return { state: 'unavailable', errors: {}, message: copy.unavailable }
    return { state: 'authenticated', errors: {}, message: '' }
  }

  if (response.status === 429) {
    const failure = await readFailure(response)
    return {
      state: 'limited',
      errors: {},
      message: tooManyAttempts(response.headers.get('Retry-After'), failure.message),
    }
  }

  if (response.status === 401) {
    const failure = await readFailure(response)
    return {
      state: 'invalid',
      errors: failure.errors,
      message: failure.message || copy.rejected,
    }
  }

  if (response.status === 400 || response.status === 409) {
    const failure = await readFailure(response)
    return {
      state: 'invalid',
      errors: failure.errors,
      message: failure.message || INVALID_MESSAGE,
    }
  }

  return { state: 'unavailable', errors: {}, message: copy.unavailable }
}

async function readStudent(response: Response): Promise<Student | null> {
  const body = await readBody(response)
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null
  const record = body as Record<string, unknown>
  if (typeof record.id !== 'string' || record.id.length === 0) return null
  if (typeof record.username !== 'string' || record.username.length === 0) return null
  if (typeof record.email !== 'string' || record.email.length === 0) return null
  return {
    id: record.id,
    username: record.username,
    email: record.email,
    isGuest: record.isGuest === true,
  }
}

async function readFailure(response: Response): Promise<{ errors: Record<string, string>; message: string }> {
  const body = await readBody(response)
  return {
    errors: fieldErrors(body),
    message: failureMessage(body),
  }
}

async function readBody(response: Response): Promise<unknown> {
  try {
    return await response.json()
  } catch {
    return undefined
  }
}

function tooManyAttempts(retryAfter: string | null, serverMessage: string): string {
  const seconds = retryAfterSeconds(retryAfter)
  if (seconds === null) return serverMessage || LIMITED_FALLBACK
  const minutes = Math.max(1, Math.ceil(seconds / 60))
  const unit = minutes === 1 ? 'minute' : 'minutes'
  return `Too many attempts. Please try again in ${minutes} ${unit}.`
}

function retryAfterSeconds(header: string | null): number | null {
  if (header === null) return null
  const text = header.trim()
  if (!/^\d+$/.test(text)) return null
  const seconds = Number(text)
  if (!Number.isSafeInteger(seconds)) return null
  return seconds
}

function fieldErrors(body: unknown): Record<string, string> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return {}
  const errors = (body as { errors?: unknown }).errors
  if (!errors || typeof errors !== 'object' || Array.isArray(errors)) return {}
  const mapped: Record<string, string> = {}
  for (const [field, message] of Object.entries(errors)) {
    if (typeof message === 'string' && message.trim().length > 0) mapped[field] = message
  }
  return mapped
}

function failureMessage(body: unknown): string {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return ''
  const message = (body as { message?: unknown }).message
  return typeof message === 'string' ? message.trim() : ''
}
