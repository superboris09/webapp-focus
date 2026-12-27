/**
 * Field limits shared with the signup and login forms.
 * Usernames and emails are trimmed. Passwords are not.
 */

export const USERNAME_MIN = 3
export const USERNAME_MAX = 32
export const EMAIL_MAX = 254
export const PASSWORD_MIN = 8
export const PASSWORD_MAX = 128

const USERNAME_CHARS = /^[A-Za-z0-9_-]+$/
const EMAIL_SHAPE = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/

export const INVALID_MESSAGE = 'Check the highlighted fields.'

export type SignupInput = {
  username: string
  email: string
  emailKey: string
  usernameKey: string
  password: string
}

export type LoginInput = {
  username: string
  usernameKey: string
  password: string
}

export type UsernameInput = {
  username: string
  usernameKey: string
}

export type ForgotPasswordInput = {
  email: string
  emailKey: string
  locale: 'en' | 'de'
}

export type ResetPasswordInput = {
  token: string
  password: string
}

export type FieldParse<T> =
  | { ok: true; value: T }
  | { ok: false; errors: Record<string, string> }

export function parseSignup(body: unknown): FieldParse<SignupInput> {
  const record = asRecord(body)
  if (!record) return { ok: false, errors: {} }

  const errors: Record<string, string> = {}
  const username = usernameValue(record.username, errors)
  const email = emailValue(record.email, errors)
  const password = signupPassword(record.password, errors)
  if (username === null || email === null || password === null) {
    return { ok: false, errors }
  }

  return {
    ok: true,
    value: {
      username,
      email,
      emailKey: email.toLowerCase(),
      usernameKey: username.toLowerCase(),
      password,
    },
  }
}

export function parseLogin(body: unknown): FieldParse<LoginInput> {
  const record = asRecord(body)
  if (!record) return { ok: false, errors: {} }

  const errors: Record<string, string> = {}
  const username = loginUsername(record.username, errors)
  const password = loginPassword(record.password, errors)
  if (username === null || password === null) return { ok: false, errors }

  return {
    ok: true,
    value: {
      username,
      usernameKey: username.toLowerCase(),
      password,
    },
  }
}

export function parseForgotPassword(body: unknown): FieldParse<ForgotPasswordInput> {
  const record = asRecord(body)
  if (!record) return { ok: false, errors: {} }

  const errors: Record<string, string> = {}
  const email = emailValue(record.email, errors)
  if (email === null) return { ok: false, errors }

  return {
    ok: true,
    value: {
      email,
      emailKey: email.toLowerCase(),
      locale: localeValue(record.locale),
    },
  }
}

export function parseResetPassword(body: unknown): FieldParse<ResetPasswordInput> {
  const record = asRecord(body)
  if (!record) return { ok: false, errors: {} }

  const errors: Record<string, string> = {}
  const token = resetTokenValue(record.token, errors)
  const password = signupPassword(record.password, errors)
  if (token === null || password === null) return { ok: false, errors }

  return {
    ok: true,
    value: { token, password },
  }
}

export function parseUsernameChoice(body: unknown): FieldParse<UsernameInput> {
  const record = asRecord(body)
  if (!record) return { ok: false, errors: {} }

  const errors: Record<string, string> = {}
  const username = usernameValue(record.username, errors)
  if (username === null) return { ok: false, errors }

  return {
    ok: true,
    value: {
      username,
      usernameKey: username.toLowerCase(),
    },
  }
}

function asRecord(
  body: unknown,
): { username: unknown; email: unknown; password: unknown; token: unknown; locale: unknown } | null {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) return null
  return {
    username: readOwn(body, 'username'),
    email: readOwn(body, 'email'),
    password: readOwn(body, 'password'),
    token: readOwn(body, 'token'),
    locale: readOwn(body, 'locale'),
  }
}

function localeValue(value: unknown): 'en' | 'de' {
  return value === 'de' ? 'de' : 'en'
}

const RESET_TOKEN_SHAPE = /^[A-Za-z0-9_-]{20,128}$/

function resetTokenValue(value: unknown, errors: Record<string, string>): string | null {
  const token = asText(value)
  if (token === null || token.length === 0) {
    errors.token = 'This reset link is invalid or has expired.'
    return null
  }
  if (!RESET_TOKEN_SHAPE.test(token)) {
    errors.token = 'This reset link is invalid or has expired.'
    return null
  }
  return token
}

function readOwn(body: object, key: string): unknown {
  if (!Object.hasOwn(body, key)) return undefined
  return (body as Record<string, unknown>)[key]
}

function asText(value: unknown): string | null {
  return typeof value === 'string' ? value : null
}

function loginUsername(value: unknown, errors: Record<string, string>): string | null {
  const text = asText(value)
  const username = text === null ? '' : text.trim()
  if (!username) {
    errors.username = 'Enter your username.'
    return null
  }
  if (username.length > USERNAME_MAX) {
    errors.username = `Use ${USERNAME_MAX} characters or fewer.`
    return null
  }
  return username
}

function usernameValue(value: unknown, errors: Record<string, string>): string | null {
  const text = asText(value)
  const username = text === null ? '' : text.trim()
  if (!username) {
    errors.username = 'Choose a username for the account.'
    return null
  }
  if (username.length < USERNAME_MIN) {
    errors.username = `Use at least ${USERNAME_MIN} characters.`
    return null
  }
  if (username.length > USERNAME_MAX) {
    errors.username = `Use ${USERNAME_MAX} characters or fewer.`
    return null
  }
  if (!USERNAME_CHARS.test(username)) {
    errors.username = 'Use letters, numbers, hyphens, or underscores.'
    return null
  }
  return username
}

function emailValue(value: unknown, errors: Record<string, string>): string | null {
  const text = asText(value)
  const email = text === null ? '' : text.trim()
  if (!email) {
    errors.email = 'Enter an email address.'
    return null
  }
  if (email.length > EMAIL_MAX) {
    errors.email = `Use ${EMAIL_MAX} characters or fewer.`
    return null
  }
  if (email.includes('..') || !EMAIL_SHAPE.test(email)) {
    errors.email = 'Enter an email address with a name and a domain.'
    return null
  }
  return email
}

function signupPassword(value: unknown, errors: Record<string, string>): string | null {
  const password = asText(value)
  if (password === null || password.length < PASSWORD_MIN) {
    errors.password = `Use at least ${PASSWORD_MIN} characters.`
    return null
  }
  if (password.length > PASSWORD_MAX) {
    errors.password = `Use ${PASSWORD_MAX} characters or fewer.`
    return null
  }
  return password
}

function loginPassword(value: unknown, errors: Record<string, string>): string | null {
  const password = asText(value)
  if (password === null || password.length === 0) {
    errors.password = 'Enter your password.'
    return null
  }
  if (password.length > PASSWORD_MAX) {
    errors.password = `Use ${PASSWORD_MAX} characters or fewer.`
    return null
  }
  return password
}
