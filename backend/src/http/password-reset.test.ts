import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, describe, it } from 'node:test'

import { createApp } from '../app.js'
import { AUTH_LIMITS } from '../identity/auth-limits.js'
import { FORGOT_PASSWORD_OK, RESET_LINK_INVALID } from '../identity/password-reset.js'
import type { MailHttp, PasswordResetMail } from '../identity/mail.js'
import { migrate } from '../storage/migrate.js'
import { migrationsDirectory } from '../storage/paths.js'
import { openSqliteDatabase } from '../storage/sqlite.js'
import { startHttpServer } from './server.js'

const START = Date.parse('2026-06-01T00:00:00.000Z')
const PUBLIC_BASE = 'http://127.0.0.1:5173'
const GENERIC = { ok: true, message: FORGOT_PASSWORD_OK }

type ApiResult = {
  status: number
  body: unknown
  cookies: string[]
}

type SentMail = PasswordResetMail

function recordingMailer(sent: SentMail[]) {
  return {
    async sendPasswordReset(message: PasswordResetMail) {
      sent.push(message)
    },
    async pretendSend() {},
  }
}

describe('password reset http', () => {
  const directory = mkdtempSync(join(tmpdir(), 'password-reset-'))
  const db = openSqliteDatabase(join(directory, 'app.db'))
  migrate(db, migrationsDirectory)
  const clock = { now: START }
  const sent: SentMail[] = []
  const server = startHttpServer(
    createApp(db, {
      now: () => clock.now,
      oauth: { publicBaseUrl: PUBLIC_BASE, google: null, facebook: null },
      mailer: recordingMailer(sent),
    }),
    { trustProxyHops: 1 },
  )
  let base = ''

  before(async () => {
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve())
    })
    const address = server.address()
    assert.ok(address && typeof address === 'object')
    base = `http://127.0.0.1:${address.port}`
  })

  after(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()))
    })
    db.close()
    rmSync(directory, { recursive: true, force: true })
  })

  async function api(path: string, init: RequestInit & { cookie?: string; ip?: string } = {}): Promise<ApiResult> {
    const { cookie, ip, ...rest } = init
    const headers = new Headers(rest.headers)
    if (rest.body !== undefined && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json')
    }
    if (cookie) headers.set('cookie', cookie)
    if (ip) headers.set('X-Forwarded-For', ip)
    else if (!headers.has('X-Forwarded-For')) headers.set('X-Forwarded-For', '203.0.113.10')
    const response = await fetch(`${base}${path}`, { ...rest, headers })
    const text = await response.text()
    return {
      status: response.status,
      body: text ? (JSON.parse(text) as unknown) : null,
      cookies: response.headers.getSetCookie(),
    }
  }

  function cookiePair(cookies: string[]): string {
    const header = cookies.find((value) => value.startsWith('session='))
    assert.ok(header)
    return header.split(';')[0] ?? ''
  }

  function tokenFrom(url: string): string {
    const parsed = new URL(url)
    const token = parsed.searchParams.get('token')
    assert.ok(token)
    return token
  }

  it('resets the password, rejects the old one, and signs in with the new one', async () => {
    sent.length = 0
    const created = await api('/api/signup', {
      method: 'POST',
      ip: '203.0.113.11',
      body: JSON.stringify({
        username: 'reset_ada',
        email: 'ResetAda@Example.com',
        password: 'correct horse',
      }),
    })
    assert.equal(created.status, 201)
    const oldCookie = cookiePair(created.cookies)

    const requested = await api('/api/forgot-password', {
      method: 'POST',
      ip: '203.0.113.11',
      body: JSON.stringify({ email: 'resetada@example.com', locale: 'en' }),
    })
    assert.equal(requested.status, 200)
    assert.deepEqual(requested.body, GENERIC)
    assert.equal(sent.length, 1)
    assert.equal(sent[0]?.to, 'ResetAda@Example.com')
    assert.match(sent[0]?.resetUrl ?? '', /^http:\/\/127\.0\.0\.1:5173\/reset-password\?token=/)
    assert.equal(sent[0]?.expiresMinutes, 30)

    const token = tokenFrom(sent[0]!.resetUrl)
    const stored = db.get('SELECT token_hash FROM password_reset_tokens')
    assert.equal(typeof stored?.token_hash, 'string')
    assert.notEqual(stored?.token_hash, token)

    const reset = await api('/api/reset-password', {
      method: 'POST',
      ip: '203.0.113.11',
      body: JSON.stringify({ token, password: 'new-correct-horse' }),
    })
    assert.equal(reset.status, 200)
    assert.deepEqual(reset.body, { ok: true })
    assert.equal((await api('/api/me', { cookie: oldCookie })).status, 401)

    const oldLogin = await api('/api/login', {
      method: 'POST',
      ip: '203.0.113.11',
      body: JSON.stringify({ username: 'reset_ada', password: 'correct horse' }),
    })
    assert.equal(oldLogin.status, 401)

    const nextLogin = await api('/api/login', {
      method: 'POST',
      ip: '203.0.113.11',
      body: JSON.stringify({ username: 'reset_ada', password: 'new-correct-horse' }),
    })
    assert.equal(nextLogin.status, 200)
    assert.equal((await api('/api/me', { cookie: cookiePair(nextLogin.cookies) })).status, 200)

    const account = db.get('SELECT email_verified FROM accounts WHERE username_key = ?', ['reset_ada'])
    assert.equal(account?.email_verified, 1)
  })

  it('treats a used or expired token as invalid and keeps a second session signed out', async () => {
    sent.length = 0
    const created = await api('/api/signup', {
      method: 'POST',
      ip: '203.0.113.12',
      body: JSON.stringify({
        username: 'reset_bea',
        email: 'bea@example.com',
        password: 'correct horse',
      }),
    })
    const firstCookie = cookiePair(created.cookies)
    const secondLogin = await api('/api/login', {
      method: 'POST',
      ip: '203.0.113.12',
      body: JSON.stringify({ username: 'reset_bea', password: 'correct horse' }),
    })
    const secondCookie = cookiePair(secondLogin.cookies)

    await api('/api/forgot-password', {
      method: 'POST',
      ip: '203.0.113.12',
      body: JSON.stringify({ email: 'bea@example.com' }),
    })
    const token = tokenFrom(sent[0]!.resetUrl)
    const first = await api('/api/reset-password', {
      method: 'POST',
      ip: '203.0.113.12',
      body: JSON.stringify({ token, password: 'another-horse' }),
    })
    assert.equal(first.status, 200)
    const reused = await api('/api/reset-password', {
      method: 'POST',
      ip: '203.0.113.12',
      body: JSON.stringify({ token, password: 'third-horse-xx' }),
    })
    assert.equal(reused.status, 400)
    assert.equal((reused.body as { message: string }).message, RESET_LINK_INVALID)
    assert.equal((await api('/api/me', { cookie: firstCookie })).status, 401)
    assert.equal((await api('/api/me', { cookie: secondCookie })).status, 401)

    sent.length = 0
    await api('/api/forgot-password', {
      method: 'POST',
      ip: '203.0.113.12',
      body: JSON.stringify({ email: 'bea@example.com' }),
    })
    const expiring = tokenFrom(sent[0]!.resetUrl)
    clock.now += 30 * 60 * 1000 + 1
    const expired = await api('/api/reset-password', {
      method: 'POST',
      ip: '203.0.113.12',
      body: JSON.stringify({ token: expiring, password: 'expired-horse' }),
    })
    assert.equal(expired.status, 400)
    assert.equal((expired.body as { message: string }).message, RESET_LINK_INVALID)
    clock.now = START
  })

  it('returns the same success for an unknown email and ignores a guest account', async () => {
    sent.length = 0
    const unknown = await api('/api/forgot-password', {
      method: 'POST',
      ip: '203.0.113.13',
      body: JSON.stringify({ email: 'nobody@example.com' }),
    })
    assert.equal(unknown.status, 200)
    assert.deepEqual(unknown.body, GENERIC)
    assert.equal(sent.length, 0)

    const guest = await api('/api/auth/guest', { method: 'POST', ip: '203.0.113.13', body: '{}' })
    assert.equal(guest.status, 201)
    const guestEmail = (guest.body as { email: string }).email
    const guestReset = await api('/api/forgot-password', {
      method: 'POST',
      ip: '203.0.113.13',
      body: JSON.stringify({ email: guestEmail }),
    })
    assert.equal(guestReset.status, 200)
    assert.deepEqual(guestReset.body, GENERIC)
    assert.equal(sent.length, 0)
  })

  it('rate limits forgot-password requests per email and per address', async () => {
    const email = 'limit-reset@example.com'
    for (let i = 0; i < AUTH_LIMITS.forgotPasswordEmail.limit; i += 1) {
      const allowed = await api('/api/forgot-password', {
        method: 'POST',
        headers: { 'X-Forwarded-For': '203.0.113.80' },
        body: JSON.stringify({ email }),
      })
      assert.equal(allowed.status, 200)
    }
    const limitedEmail = await api('/api/forgot-password', {
      method: 'POST',
      headers: { 'X-Forwarded-For': '203.0.113.81' },
      body: JSON.stringify({ email }),
    })
    assert.equal(limitedEmail.status, 429)
    assert.equal((limitedEmail.body as { error: string }).error, 'rate_limited')

    const ip = '203.0.113.90'
    for (let i = 0; i < AUTH_LIMITS.forgotPasswordIp.limit; i += 1) {
      const allowed = await api('/api/forgot-password', {
        method: 'POST',
        headers: { 'X-Forwarded-For': ip },
        body: JSON.stringify({ email: `ip-limit-${i}@example.com` }),
      })
      assert.equal(allowed.status, 200)
    }
    const limitedIp = await api('/api/forgot-password', {
      method: 'POST',
      headers: { 'X-Forwarded-For': ip },
      body: JSON.stringify({ email: 'ip-limit-more@example.com' }),
    })
    assert.equal(limitedIp.status, 429)
  })
})

describe('password reset mail', () => {
  it('posts the Resend payload when a key and sender are configured', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'password-reset-mail-'))
    const db = openSqliteDatabase(join(directory, 'app.db'))
    migrate(db, migrationsDirectory)
    const calls: { url: string; body: string; authorization: string }[] = []
    const mailHttp: MailHttp = async (url, init) => {
      calls.push({
        url,
        body: init.body ?? '',
        authorization: init.headers?.Authorization ?? '',
      })
      return { ok: true, status: 200 }
    }
    const server = startHttpServer(
      createApp(db, {
        oauth: { publicBaseUrl: PUBLIC_BASE, google: null, facebook: null },
        mail: {
          publicBaseUrl: PUBLIC_BASE,
          resendApiKey: 're_test_key',
          mailFrom: 'Focus <noreply@example.com>',
          production: false,
        },
        mailHttp,
      }),
    )
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve())
    })
    const address = server.address()
    assert.ok(address && typeof address === 'object')
    const base = `http://127.0.0.1:${address.port}`
    try {
      const created = await fetch(`${base}/api/signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'mail_ada',
          email: 'mail-ada@example.com',
          password: 'correct horse',
        }),
      })
      assert.equal(created.status, 201)
      const requested = await fetch(`${base}/api/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'mail-ada@example.com', locale: 'de' }),
      })
      assert.equal(requested.status, 200)
      assert.equal(calls.length, 1)
      assert.equal(calls[0]?.url, 'https://api.resend.com/emails')
      assert.equal(calls[0]?.authorization, 'Bearer re_test_key')
      const payload = JSON.parse(calls[0]?.body ?? '{}') as {
        from: string
        to: string[]
        subject: string
        text: string
      }
      assert.equal(payload.from, 'Focus <noreply@example.com>')
      assert.deepEqual(payload.to, ['mail-ada@example.com'])
      assert.equal(payload.subject, 'Focus: Passwort zurücksetzen')
      assert.match(payload.text, /30 Minuten/)
      assert.match(payload.text, /\/reset-password\?token=/)
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()))
      })
      db.close()
      rmSync(directory, { recursive: true, force: true })
    }
  })

  it('logs the reset URL in local development when the mail key is empty', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'password-reset-dev-'))
    const db = openSqliteDatabase(join(directory, 'app.db'))
    migrate(db, migrationsDirectory)
    const lines: string[] = []
    const original = console.log
    console.log = (...args: unknown[]) => {
      lines.push(args.map(String).join(' '))
    }
    const server = startHttpServer(
      createApp(db, {
        oauth: { publicBaseUrl: PUBLIC_BASE, google: null, facebook: null },
        mail: {
          publicBaseUrl: PUBLIC_BASE,
          resendApiKey: '',
          mailFrom: '',
          production: false,
        },
      }),
    )
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve())
    })
    const address = server.address()
    assert.ok(address && typeof address === 'object')
    const base = `http://127.0.0.1:${address.port}`
    try {
      const created = await fetch(`${base}/api/signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'dev_ada',
          email: 'dev-ada@example.com',
          password: 'correct horse',
        }),
      })
      assert.equal(created.status, 201)
      const requested = await fetch(`${base}/api/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'dev-ada@example.com' }),
      })
      assert.equal(requested.status, 200)
      assert.equal(
        lines.some((line) => line.startsWith('password reset link: http://127.0.0.1:5173/reset-password?token=')),
        true,
      )
    } finally {
      console.log = original
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()))
      })
      db.close()
      rmSync(directory, { recursive: true, force: true })
    }
  })
})
