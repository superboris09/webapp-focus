import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  INVALID_MESSAGE,
  LOGIN_UNAVAILABLE,
  SIGNUP_UNAVAILABLE,
  assessLogin,
  assessSignup,
  idleAccount,
  readCurrentStudent,
  requestLogin,
  requestLogout,
  requestSignup,
  reviseAccount,
} from './accountClient'
import type { AccountInput } from './accountFields'

const validSignup = (): AccountInput => ({
  username: 'ada',
  email: 'a@b.c',
  confirmEmail: 'A@B.C',
  password: 'long-enough',
  confirm: 'long-enough',
})

const ada = { id: 'student-1', username: 'ada', email: 'a@b.c' }

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function mockFetch(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  const fetchMock = vi.fn((url: unknown, init?: RequestInit) => handler(String(url), init))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('account client', () => {
  it('starts idle and does not treat a valid shape as signed in', () => {
    expect(idleAccount.state).toBe('idle')
    expect(idleAccount).not.toHaveProperty('ready')
    expect(idleAccount).not.toHaveProperty('authenticated')

    const shape = assessLogin('student@school.edu', ' ')
    expect(shape.state).toBe('submitting')
    expect(shape.message).toBe('')
    expect(shape).not.toHaveProperty('ready')
    expect(shape).not.toHaveProperty('token')

    const signup = assessSignup(validSignup())
    expect(signup.state).toBe('submitting')
    expect(signup.errors).toEqual({})
  })

  it('keeps an invalid login as invalid, including a blank password', () => {
    const result = assessLogin('a@b.c', '')
    expect(result.state).toBe('invalid')
    expect(result.message).toBe(INVALID_MESSAGE)
    expect(result.errors.password).toBe('Enter your password.')
  })

  it('signs in when login returns the student', async () => {
    const fetchMock = mockFetch(() => jsonResponse(200, ada))

    const result = await requestLogin('  a@b.c  ', 'long-enough')

    expect(result.state).toBe('authenticated')
    expect(result.errors).toEqual({})
    expect(result.message).toBe('')
    expect(fetchMock).toHaveBeenCalledWith('/api/login', expect.objectContaining({
      method: 'POST',
      credentials: 'include',
      body: JSON.stringify({ email: 'a@b.c', password: 'long-enough' }),
    }))
  })

  it('creates an account when signup returns the student', async () => {
    const fetchMock = mockFetch(() => jsonResponse(201, { ...ada, email: 'Ada@Example.com' }))
    const input = { ...validSignup(), username: '  ada  ', email: 'Ada@Example.com', password: '  long-enough  ' }

    const result = await requestSignup(input)

    expect(result.state).toBe('authenticated')
    expect(result.errors).toEqual({})
    expect(result.message.toLowerCase()).not.toContain('confirmation email')
    expect(fetchMock).toHaveBeenCalledWith('/api/signup', expect.objectContaining({
      method: 'POST',
      credentials: 'include',
      body: JSON.stringify({ username: 'ada', email: 'Ada@Example.com', password: '  long-enough  ' }),
    }))
  })

  it('shows the login rejection and does not sign in on 401', async () => {
    const fetchMock = mockFetch(() => jsonResponse(401, {
      error: 'invalid',
      errors: {},
      message: 'The email or password does not match an account.',
    }))

    const result = await requestLogin('a@b.c', 'wrong-password')

    expect(result.state).toBe('invalid')
    expect(result.errors).toEqual({})
    expect(result.message).toBe('The email or password does not match an account.')
    expect(result.message).not.toBe(LOGIN_UNAVAILABLE)
    expect(fetchMock).toHaveBeenCalledWith('/api/login', expect.objectContaining({ credentials: 'include' }))
  })

  it('maps 400 field errors onto the form', async () => {
    mockFetch(() => jsonResponse(400, {
      error: 'invalid',
      errors: { password: 'Use at least 8 characters.', ignored: 12 },
      message: 'Check the highlighted fields.',
    }))

    const result = await requestSignup(validSignup())

    expect(result.state).toBe('invalid')
    expect(result.message).toBe(INVALID_MESSAGE)
    expect(result.errors).toEqual({ password: 'Use at least 8 characters.' })
  })

  it('maps 409 field errors onto the form', async () => {
    const fetchMock = mockFetch(() => jsonResponse(409, {
      error: 'invalid',
      errors: {
        username: 'That username is already taken.',
        email: 'An account with that email already exists.',
      },
      message: 'Check the highlighted fields.',
    }))

    const result = await requestSignup(validSignup())

    expect(result.state).toBe('invalid')
    expect(result.message).toBe('Check the highlighted fields.')
    expect(result.errors).toEqual({
      username: 'That username is already taken.',
      email: 'An account with that email already exists.',
    })
    expect(fetchMock).toHaveBeenCalledWith('/api/signup', expect.objectContaining({ credentials: 'include' }))
  })

  it('does not pretend a login succeeded when the service is down', async () => {
    mockFetch(() => Promise.reject(new TypeError('network down')))

    const result = await requestLogin('a@b.c', 'long-enough')

    expect(result.state).toBe('unavailable')
    expect(result.message).toBe(LOGIN_UNAVAILABLE)
    expect(result.message.toLowerCase()).not.toContain('accepted')
  })

  it('does not pretend an account was created when signup fails', async () => {
    mockFetch(() => jsonResponse(500, { error: 'internal' }))

    const result = await requestSignup(validSignup())

    expect(result.state).toBe('unavailable')
    expect(result.message).toBe(SIGNUP_UNAVAILABLE)
    expect(result.message.toLowerCase()).toContain('no confirmation email')
  })

  it('does not treat a success status without a student as signed in', async () => {
    mockFetch(() => jsonResponse(200, { error: 'invalid' }))

    const result = await requestLogin('a@b.c', 'long-enough')

    expect(result.state).toBe('unavailable')
    expect(result.message).toBe(LOGIN_UNAVAILABLE)
  })

  it('reads the current student and clears the session on logout', async () => {
    const fetchMock = mockFetch((url) => {
      if (url === '/api/me') return jsonResponse(200, ada)
      return jsonResponse(200, { ok: true })
    })

    await expect(readCurrentStudent()).resolves.toEqual(ada)
    await expect(requestLogout()).resolves.toBe(true)

    expect(fetchMock).toHaveBeenNthCalledWith(1, '/api/me', expect.objectContaining({
      method: 'GET',
      credentials: 'include',
    }))
    expect(fetchMock).toHaveBeenNthCalledWith(2, '/api/logout', expect.objectContaining({
      method: 'POST',
      credentials: 'include',
    }))
  })

  it('treats a missing session as signed out', async () => {
    mockFetch(() => jsonResponse(401, { error: 'unauthenticated', errors: {}, message: 'Sign in to continue.' }))

    await expect(readCurrentStudent()).resolves.toBeNull()
  })

  it('reports logout failure when the service is down', async () => {
    mockFetch(() => Promise.reject(new TypeError('network down')))

    await expect(requestLogout()).resolves.toBe(false)
  })

  it('updates field errors after an attempt and clears them when the shape is fixed', () => {
    const invalid = assessSignup({ ...validSignup(), username: 'no' })
    expect(invalid.state).toBe('invalid')

    const still = reviseAccount(invalid, { email: 'Enter an email address.' })
    expect(still.state).toBe('invalid')
    expect(still.errors).toEqual({ email: 'Enter an email address.' })
    expect(still.message).toBe(INVALID_MESSAGE)

    expect(reviseAccount(still, {})).toEqual(idleAccount)

    const unavailable = {
      state: 'unavailable' as const,
      errors: {},
      message: SIGNUP_UNAVAILABLE,
    }
    expect(reviseAccount(unavailable, {})).toEqual(idleAccount)
    expect(reviseAccount(unavailable, { username: 'Use at least 3 characters.' }).state).toBe('invalid')

    const signedIn = { state: 'authenticated' as const, errors: {}, message: '' }
    expect(reviseAccount(signedIn, {})).toEqual(signedIn)
  })
})
