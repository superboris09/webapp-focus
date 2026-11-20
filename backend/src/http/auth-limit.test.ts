import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, describe, it } from 'node:test'

import { createApp } from '../app.js'
import { AUTH_LIMITS } from '../identity/auth-limits.js'
import { authLimitKeys } from '../identity/auth-rate-limit.js'
import { requiredInteger } from '../storage/rows.js'
import { migrate } from '../storage/migrate.js'
import { migrationsDirectory } from '../storage/paths.js'
import { openSqliteDatabase } from '../storage/sqlite.js'
import { startHttpServer } from './server.js'

const START = Date.parse('2026-06-01T00:00:00.000Z')
const LIMITED = {
  error: 'rate_limited',
  errors: {},
  message: 'Too many attempts. Please try again in 15 minutes.',
}
const LOGIN_FAILED = {
  error: 'invalid',
  errors: {},
  message: 'The email or password does not match an account.',
}

type ApiResult = {
  status: number
  body: unknown
  cookies: string[]
  retryAfter: string | null
}

function harness(trustProxyHops: number) {
  const directory = mkdtempSync(join(tmpdir(), 'auth-http-'))
  const db = openSqliteDatabase(join(directory, 'app.db'))
  migrate(db, migrationsDirectory)
  const clock = { now: START }
  const server = startHttpServer(createApp(db, { now: () => clock.now }), { trustProxyHops })
  let base = ''

  async function post(path: string, body: unknown, ip: string): Promise<ApiResult> {
    const response = await fetch(`${base}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': ip,
      },
      body: JSON.stringify(body),
    })
    const text = await response.text()
    return {
      status: response.status,
      body: text ? (JSON.parse(text) as unknown) : null,
      cookies: response.headers.getSetCookie(),
      retryAfter: response.headers.get('retry-after'),
    }
  }

  return {
    directory,
    db,
    server,
    clock,
    post,
    setBase(value: string) {
      base = value
    },
    reset() {
      clock.now = START
      db.run('DELETE FROM auth_rate_limits')
    },
  }
}

describe('auth limits over HTTP', { concurrency: false }, () => {
  const api = harness(1)

  before(async () => {
    await new Promise<void>((resolve, reject) => {
      api.server.once('error', reject)
      api.server.listen(0, '127.0.0.1', () => resolve())
    })
    const address = api.server.address()
    if (address === null || typeof address === 'string') throw new Error('expected a tcp port')
    api.setBase(`http://127.0.0.1:${address.port}`)
  })

  after(async () => {
    await new Promise<void>((resolve, reject) => {
      api.server.close((error) => (error ? reject(error) : resolve()))
    })
    api.db.close()
    rmSync(api.directory, { recursive: true, force: true })
  })

  it('returns 429 with Retry-After, hides whether the account exists, and expires the window', async () => {
    api.reset()
    const created = await api.post(
      '/api/signup',
      { username: 'ada_limit', email: 'Ada@Example.com', password: 'correct horse' },
      '203.0.113.1',
    )
    assert.equal(created.status, 201)

    const knownWrong = await api.post(
      '/api/login',
      { email: 'Ada@Example.com', password: 'not-the-password' },
      '::ffff:203.0.113.10',
    )
    const unknownWrong = await api.post(
      '/api/login',
      { email: 'nobody@example.com', password: 'not-the-password' },
      '203.0.113.11',
    )
    assert.equal(knownWrong.status, 401)
    assert.deepEqual(knownWrong.body, unknownWrong.body)
    assert.deepEqual(knownWrong.body, LOGIN_FAILED)

    for (let i = 0; i < 4; i += 1) {
      const again = await api.post(
        '/api/login',
        { email: 'ada@example.com', password: 'still-wrong' },
        '203.0.113.10',
      )
      assert.equal(again.status, 401)
    }
    for (let i = 0; i < 5; i += 1) {
      const again = await api.post(
        '/api/login',
        { email: 'ADA@example.com', password: 'still-wrong' },
        '::ffff:203.0.113.10',
      )
      assert.equal(again.status, 401)
    }

    const knownLimited = await api.post(
      '/api/login',
      { email: 'ada@example.com', password: 'not-the-password' },
      '203.0.113.10',
    )
    assert.equal(knownLimited.status, 429)
    assert.equal(knownLimited.retryAfter, '900')
    assert.deepEqual(knownLimited.body, LIMITED)
    assert.equal(knownLimited.cookies.length, 0)
    assert.equal(JSON.stringify(knownLimited.body).includes('ada@example.com'), false)
    assert.equal(JSON.stringify(knownLimited.body).toLowerCase().includes('exist'), false)

    for (let i = 0; i < 9; i += 1) {
      const again = await api.post(
        '/api/login',
        { email: 'nobody@example.com', password: 'not-the-password' },
        '203.0.113.11',
      )
      assert.equal(again.status, 401)
    }
    const unknownLimited = await api.post(
      '/api/login',
      { email: 'nobody@example.com', password: 'not-the-password' },
      '203.0.113.11',
    )
    assert.equal(unknownLimited.status, 429)
    assert.equal(unknownLimited.retryAfter, knownLimited.retryAfter)
    assert.deepEqual(unknownLimited.body, knownLimited.body)

    api.clock.now += AUTH_LIMITS.loginAccountIp.windowMs - 1000
    const still = await api.post(
      '/api/login',
      { email: 'ada@example.com', password: 'not-the-password' },
      '203.0.113.10',
    )
    assert.equal(still.status, 429)
    assert.equal(still.retryAfter, '1')

    api.clock.now += 1000
    const expired = await api.post(
      '/api/login',
      { email: 'ada@example.com', password: 'not-the-password' },
      '203.0.113.10',
    )
    assert.equal(expired.status, 401)
    assert.deepEqual(expired.body, LOGIN_FAILED)
  })

  it('clears the email and address counter after the password matches', async () => {
    api.reset()
    const email = 'reset@example.com'
    const ip = '203.0.113.20'
    assert.equal(
      (await api.post('/api/signup', { username: 'reset_user', email, password: 'correct horse' }, ip)).status,
      201,
    )
    for (let i = 0; i < 9; i += 1) {
      const wrong = await api.post('/api/login', { email, password: 'not-the-password' }, ip)
      assert.equal(wrong.status, 401)
    }
    const signedIn = await api.post('/api/login', { email, password: 'correct horse' }, ip)
    assert.equal(signedIn.status, 200)
    assert.equal(
      api.db.get('SELECT attempts FROM auth_rate_limits WHERE bucket = ?', [authLimitKeys.loginPair(email, ip)]),
      undefined,
    )
    const accountRow = api.db.get('SELECT attempts FROM auth_rate_limits WHERE bucket = ?', [
      authLimitKeys.loginAccount(email),
    ])
    assert.ok(accountRow)
    assert.equal(requiredInteger(accountRow, 'attempts'), 9)

    const wrongAgain = await api.post('/api/login', { email, password: 'not-the-password' }, ip)
    assert.equal(wrongAgain.status, 401)
  })

  it('does not let one email and address lock a different email or a different address', async () => {
    api.reset()
    const ip = '203.0.113.30'
    assert.equal(
      (await api.post('/api/signup', { username: 'pair_ada', email: 'pair-ada@example.com', password: 'correct horse' }, ip))
        .status,
      201,
    )
    assert.equal(
      (
        await api.post(
          '/api/signup',
          { username: 'pair_grace', email: 'pair-grace@example.com', password: 'correct horse' },
          ip,
        )
      ).status,
      201,
    )
    for (let i = 0; i < 10; i += 1) {
      const wrong = await api.post(
        '/api/login',
        { email: 'pair-ada@example.com', password: 'not-the-password' },
        ip,
      )
      assert.equal(wrong.status, 401)
    }
    const locked = await api.post(
      '/api/login',
      { email: 'pair-ada@example.com', password: 'not-the-password' },
      ip,
    )
    assert.equal(locked.status, 429)

    const otherAddress = await api.post(
      '/api/login',
      { email: 'pair-ada@example.com', password: 'not-the-password' },
      '203.0.113.31',
    )
    assert.equal(otherAddress.status, 401)
    const otherEmail = await api.post(
      '/api/login',
      { email: 'pair-grace@example.com', password: 'not-the-password' },
      ip,
    )
    assert.equal(otherEmail.status, 401)
  })

  it('trusts the right-most forwarded address and ignores a spoofed one to its left', async () => {
    api.reset()
    const real = '198.51.100.8'
    for (let i = 0; i < 10; i += 1) {
      const wrong = await api.post(
        '/api/login',
        { email: 'spoof@example.com', password: 'not-the-password' },
        `9.9.9.9, ${real}`,
      )
      assert.equal(wrong.status, 401)
    }
    const sameClient = await api.post(
      '/api/login',
      { email: 'spoof@example.com', password: 'not-the-password' },
      real,
    )
    assert.equal(sameClient.status, 429)
    const otherClient = await api.post(
      '/api/login',
      { email: 'spoof@example.com', password: 'not-the-password' },
      '198.51.100.9',
    )
    assert.equal(otherClient.status, 401)
  })

  it('does not count a login that fails the field checks', async () => {
    api.reset()
    for (let i = 0; i < 15; i += 1) {
      const empty = await api.post('/api/login', { email: 'ada@example.com', password: '' }, '203.0.113.40')
      assert.equal(empty.status, 400)
    }
    assert.equal(
      api.db.get('SELECT attempts FROM auth_rate_limits WHERE bucket = ?', [
        authLimitKeys.loginPair('ada@example.com', '203.0.113.40'),
      ]),
      undefined,
    )
    const wrong = await api.post(
      '/api/login',
      { email: 'counted@example.com', password: 'not-the-password' },
      '203.0.113.40',
    )
    assert.equal(wrong.status, 401)
  })

  it('caps signup attempts from one address', async () => {
    api.reset()
    const ip = '203.0.113.50'
    for (let i = 0; i < 19; i += 1) {
      const invalid = await api.post('/api/signup', { username: 'no', email: 'bad', password: 'short' }, ip)
      assert.equal(invalid.status, 400)
    }
    const created = await api.post(
      '/api/signup',
      { username: 'signup_ok', email: 'signup-ok@example.com', password: 'correct horse' },
      ip,
    )
    assert.equal(created.status, 201)
    const blocked = await api.post(
      '/api/signup',
      { username: 'signup_next', email: 'signup-next@example.com', password: 'correct horse' },
      ip,
    )
    assert.equal(blocked.status, 429)
    assert.equal(blocked.retryAfter, '3600')
    assert.deepEqual(blocked.body, {
      error: 'rate_limited',
      errors: {},
      message: 'Too many attempts. Please try again in 60 minutes.',
    })
    assert.equal(JSON.stringify(blocked.body).toLowerCase().includes('exist'), false)

    const otherIp = await api.post(
      '/api/signup',
      { username: 'signup_other', email: 'signup-other@example.com', password: 'correct horse' },
      '203.0.113.51',
    )
    assert.equal(otherIp.status, 201)

    api.clock.now += AUTH_LIMITS.signupIp.windowMs
    const later = await api.post(
      '/api/signup',
      { username: 'signup_later', email: 'signup-later@example.com', password: 'correct horse' },
      ip,
    )
    assert.equal(later.status, 201)
  })

  it('lets only the configured number of parallel guesses through', async () => {
    api.reset()
    const ip = '203.0.113.60'
    assert.equal(
      (
        await api.post(
          '/api/signup',
          { username: 'race_user', email: 'race@example.com', password: 'correct horse' },
          ip,
        )
      ).status,
      201,
    )
    const results = await Promise.all(
      Array.from({ length: 25 }, () =>
        api.post('/api/login', { email: 'race@example.com', password: 'not-the-password' }, ip),
      ),
    )
    const counts = { denied: 0, limited: 0 }
    for (const result of results) {
      if (result.status === 401) counts.denied += 1
      else if (result.status === 429) counts.limited += 1
      else assert.fail(`unexpected status ${result.status}`)
    }
    assert.deepEqual(counts, { denied: AUTH_LIMITS.loginAccountIp.limit, limited: 25 - AUTH_LIMITS.loginAccountIp.limit })
    for (const result of results) {
      if (result.status === 429) assert.equal(result.retryAfter, '900')
    }
  })
})

describe('auth limits ignore forwarded headers by default', { concurrency: false }, () => {
  const api = harness(0)

  before(async () => {
    await new Promise<void>((resolve, reject) => {
      api.server.once('error', reject)
      api.server.listen(0, '127.0.0.1', () => resolve())
    })
    const address = api.server.address()
    if (address === null || typeof address === 'string') throw new Error('expected a tcp port')
    api.setBase(`http://127.0.0.1:${address.port}`)
  })

  after(async () => {
    await new Promise<void>((resolve, reject) => {
      api.server.close((error) => (error ? reject(error) : resolve()))
    })
    api.db.close()
    rmSync(api.directory, { recursive: true, force: true })
  })

  it('counts every connection as the socket address', async () => {
    api.reset()
    for (let i = 0; i < 10; i += 1) {
      const wrong = await api.post(
        '/api/login',
        { email: 'direct@example.com', password: 'not-the-password' },
        '203.0.113.70',
      )
      assert.equal(wrong.status, 401)
    }
    const spoofed = await api.post(
      '/api/login',
      { email: 'direct@example.com', password: 'not-the-password' },
      '198.51.100.70',
    )
    assert.equal(spoofed.status, 429)
    assert.equal(spoofed.retryAfter, '900')
    assert.deepEqual(spoofed.body, LIMITED)
  })
})
