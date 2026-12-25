import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import AccountSummary from './AccountSummary'
import {
  INVALID_MESSAGE,
  LOGIN_UNAVAILABLE,
  SIGNUP_UNAVAILABLE,
  assessLogin,
  assessLoginAttempt,
  SIGNUP_EXISTING,
  assessSignup,
  idleAccount,
  readCurrentStudent,
  oauthStartPath,
  readOAuthProviders,
  readPendingSocial,
  requestLogin,
  requestLogout,
  requestSignup,
  requestSocialUsername,
  reviseAccount,
  showsAccountAlert,
} from './accountClient'
import type { AccountInput } from './accountFields'

const validSignup = (): AccountInput => ({
  username: 'ada',
  email: 'a@b.c',
  confirmEmail: 'A@B.C',
  password: 'long-enough',
  confirm: 'long-enough',
})

const ada = { id: 'student-1', username: 'ada', email: 'a@b.c', isGuest: false }

function jsonResponse(status: number, body: unknown, headers?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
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

    const shape = assessLogin('ada', ' ')
    expect(shape.state).toBe('submitting')
    expect(shape.message).toBe('')
    expect(shape).not.toHaveProperty('ready')
    expect(shape).not.toHaveProperty('token')

    const signup = assessSignup(validSignup())
    expect(signup.state).toBe('submitting')
    expect(signup.errors).toEqual({})
  })

  it('keeps an invalid login as invalid, including a blank password', () => {
    const result = assessLogin('ada', '')
    expect(result.state).toBe('invalid')
    expect(result.message).toBe(INVALID_MESSAGE)
    expect(result.errors.password).toBe('Enter your password.')
  })

  it('signs in when login returns the student', async () => {
    const fetchMock = mockFetch(() => jsonResponse(200, ada))

    const result = await requestLogin('  ada  ', 'long-enough')

    expect(result.state).toBe('authenticated')
    expect(result.errors).toEqual({})
    expect(result.message).toBe('')
    expect(fetchMock).toHaveBeenCalledWith('/api/login', expect.objectContaining({
      method: 'POST',
      credentials: 'include',
      body: JSON.stringify({ username: 'ada', password: 'long-enough' }),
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

  it('does not say an email is taken when signup does not open a session', async () => {
    let calls = 0
    mockFetch((url) => {
      calls += 1
      if (url === '/api/me') return jsonResponse(401, { error: 'unauthenticated', message: 'Sign in to continue.' })
      return jsonResponse(201, ada)
    })

    const result = await requestSignup(validSignup())

    expect(calls).toBe(2)
    expect(result.state).toBe('invalid')
    expect(result.errors).toEqual({})
    expect(result.message).toBe(SIGNUP_EXISTING)
    expect(result.message.toLowerCase()).not.toContain('already exists')
    expect(result.message.toLowerCase()).not.toContain('email')
  })

  it('shows the login rejection and does not sign in on 401', async () => {
    const fetchMock = mockFetch(() => jsonResponse(401, {
      error: 'invalid',
      errors: {},
      message: 'The username or password does not match an account.',
    }))

    const result = await requestLogin('ada', 'wrong-password')

    expect(result.state).toBe('invalid')
    expect(result.errors).toEqual({})
    expect(result.message).toBe('The username or password does not match an account.')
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

    const result = await requestLogin('ada', 'long-enough')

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

    const result = await requestLogin('ada', 'long-enough')

    expect(result.state).toBe('unavailable')
    expect(result.message).toBe(LOGIN_UNAVAILABLE)
  })

  it('reads the current student and clears the session on logout', async () => {
    const fetchMock = mockFetch((url) => {
      if (url === '/api/me') return jsonResponse(200, ada)
      return jsonResponse(200, { ok: true })
    })

    await expect(readCurrentStudent()).resolves.toEqual(ada)
    await expect(requestLogout()).resolves.toEqual({ server: true })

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

  it('finishes logout on this device when the service is down', async () => {
    mockFetch(() => Promise.reject(new TypeError('network down')))

    await expect(requestLogout()).resolves.toEqual({ server: false })
  })

  it('finishes logout on this device when the server keeps failing', async () => {
    mockFetch(() => jsonResponse(500, { error: 'internal' }))

    await expect(requestLogout()).resolves.toEqual({ server: false })
  })

  it('signs in after a stale signed-out response and ignores an empty draft', async () => {
    let logins = 0
    const fetchMock = mockFetch((url) => {
      if (url === '/api/logout') return jsonResponse(200, { ok: true })
      logins += 1
      if (logins === 1) return jsonResponse(401, { error: 'unauthenticated', message: 'Sign in to continue.' })
      return jsonResponse(200, ada)
    })

    const stale = { state: 'invalid' as const, errors: {}, message: 'Sign in to continue.' }
    expect(assessLoginAttempt('', '', stale).state).toBe('invalid')
    expect(assessLoginAttempt('ada', 'long-enough', stale).state).toBe('submitting')

    const result = await requestLogin('ada', 'long-enough')
    expect(result.state).toBe('authenticated')
    expect(fetchMock).toHaveBeenCalledWith('/api/logout', expect.objectContaining({ method: 'POST' }))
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

  it('shows a wait message when login is rate limited', async () => {
    mockFetch(() => jsonResponse(429, {
      error: 'rate_limited',
      errors: { email: 'should not be shown' },
      message: 'Too many attempts. Please try again later.',
    }, { 'Retry-After': '900' }))

    const result = await requestLogin('ada', 'long-enough')

    expect(result.state).toBe('limited')
    expect(result.errors).toEqual({})
    expect(result.message).toBe('Too many attempts. Please try again in 15 minutes.')
    expect(result.message).not.toBe(LOGIN_UNAVAILABLE)
    expect(showsAccountAlert(result)).toBe(true)
    expect(showsAccountAlert(idleAccount)).toBe(false)
  })

  it('shows a wait message when signup is rate limited', async () => {
    mockFetch(() => jsonResponse(429, {
      error: 'rate_limited',
      errors: {},
      message: 'Too many attempts. Please try again later.',
    }, { 'Retry-After': '60' }))

    const result = await requestSignup(validSignup())

    expect(result.state).toBe('limited')
    expect(result.errors).toEqual({})
    expect(result.message).toBe('Too many attempts. Please try again in 1 minute.')
    expect(result.message).not.toBe(SIGNUP_UNAVAILABLE)
  })

  it('keeps the wait message while the fields change and uses the server message without Retry-After', async () => {
    mockFetch(() => jsonResponse(429, {
      error: 'rate_limited',
      errors: {},
      message: 'Too many attempts. Please try again in 2 minutes.',
    }, { 'Retry-After': '120' }))
    const fromHeader = await requestLogin('ada', 'long-enough')
    expect(fromHeader.message).toBe('Too many attempts. Please try again in 2 minutes.')
    expect(reviseAccount(fromHeader, { email: 'Enter an email address.' })).toEqual(fromHeader)

    mockFetch(() => jsonResponse(429, {
      error: 'rate_limited',
      errors: {},
      message: 'Too many attempts. Please try again in 2 minutes.',
    }))
    const fromBody = await requestSignup(validSignup())
    expect(fromBody.message).toBe('Too many attempts. Please try again in 2 minutes.')

    const html = renderToStaticMarkup(createElement(AccountSummary, { result: fromHeader }))
    expect(html).toContain('form-alert')
    expect(html).toContain('role="alert"')
    expect(html).toContain('Too many attempts. Please try again in 2 minutes.')
    expect(renderToStaticMarkup(createElement(AccountSummary, { result: idleAccount }))).toBe('')
  })

  it('hides social providers when the account service says they are off', async () => {
    mockFetch(() => jsonResponse(200, { google: false, facebook: false }))
    await expect(readOAuthProviders()).resolves.toEqual({ google: false, facebook: false })
  })

  it('reads a pending social signup without exposing tokens', async () => {
    mockFetch(() => jsonResponse(200, {
      suggestedUsername: 'ada_lovelace',
      provider: 'google',
      nextPath: '/timer',
    }))
    await expect(readPendingSocial()).resolves.toEqual({
      suggestedUsername: 'ada_lovelace',
      provider: 'google',
      nextPath: '/timer',
    })
    expect(oauthStartPath('google', '/dashboard')).toBe('/api/auth/google/start?next=%2Fdashboard')
  })

  it('creates the social account after the student picks a username', async () => {
    const fetchMock = mockFetch(() => jsonResponse(201, ada))
    const result = await requestSocialUsername('  ada  ')
    expect(result.state).toBe('authenticated')
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/complete', expect.objectContaining({
      method: 'POST',
      credentials: 'include',
      body: JSON.stringify({ username: 'ada' }),
    }))
  })
})
