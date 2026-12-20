import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, describe, it } from 'node:test'

import { createApp } from '../app.js'
import type { OAuthRuntimeConfig } from '../identity/oauth-config.js'
import type { OAuthHttp } from '../identity/oauth-providers.js'
import { migrate } from '../storage/migrate.js'
import { migrationsDirectory } from '../storage/paths.js'
import { openSqliteDatabase } from '../storage/sqlite.js'
import { startHttpServer } from './server.js'

const PUBLIC_BASE = 'http://127.0.0.1:5173'

type ApiResult = {
  status: number
  body: unknown
  cookies: string[]
  location: string | null
  headers: Headers
}

type Profile = {
  id: string
  email: string | null
  emailVerified: boolean
  name: string
}

function oauthConfig(overrides: Partial<OAuthRuntimeConfig> = {}): OAuthRuntimeConfig {
  return {
    publicBaseUrl: PUBLIC_BASE,
    google: { clientId: 'google-client', clientSecret: 'google-secret' },
    facebook: { clientId: 'facebook-app', clientSecret: 'facebook-secret' },
    ...overrides,
  }
}

function mockHttp(profile: Profile, provider: 'google' | 'facebook' = 'google'): OAuthHttp {
  return async (url, init) => {
    const parsed = new URL(url)
    if (provider === 'google' && parsed.origin === 'https://oauth2.googleapis.com' && parsed.pathname === '/token') {
      const body = new URLSearchParams(init.body ?? '')
      assert.equal(body.get('redirect_uri'), `${PUBLIC_BASE}/api/auth/google/callback`)
      assert.equal(body.get('client_id'), 'google-client')
      assert.equal(body.get('client_secret'), 'google-secret')
      assert.ok(body.get('code_verifier'))
      assert.equal(body.get('code'), 'google-code')
      return jsonResponse({ access_token: 'google-access' })
    }
    if (provider === 'google' && parsed.href.startsWith('https://openidconnect.googleapis.com/v1/userinfo')) {
      assert.equal(init.headers?.Authorization, 'Bearer google-access')
      return jsonResponse({
        sub: profile.id,
        email: profile.email,
        email_verified: profile.emailVerified,
        name: profile.name,
      })
    }
    if (provider === 'facebook' && parsed.pathname.endsWith('/oauth/access_token')) {
      const body = new URLSearchParams(init.body ?? '')
      assert.equal(body.get('redirect_uri'), `${PUBLIC_BASE}/api/auth/facebook/callback`)
      assert.equal(body.get('client_secret'), 'facebook-secret')
      assert.ok(body.get('code_verifier'))
      return jsonResponse({ access_token: 'facebook-access' })
    }
    if (provider === 'facebook' && parsed.pathname.endsWith('/me')) {
      return jsonResponse({ id: profile.id, name: profile.name, email: profile.email })
    }
    return { ok: false, status: 404, json: async () => ({}) }
  }
}

function jsonResponse(body: unknown) {
  return { ok: true, status: 200, json: async () => body }
}

function cookiePair(cookies: string[], name: string): string {
  const header = cookies.find((cookie) => cookie.startsWith(`${name}=`))
  assert.ok(header, `missing ${name} cookie`)
  const pair = header.split(';')[0]
  assert.ok(pair)
  assert.match(header, /HttpOnly/)
  assert.match(header, /SameSite=Lax/)
  return pair
}

describe('oauth http', { concurrency: false }, () => {
  const directory = mkdtempSync(join(tmpdir(), 'oauth-http-'))
  const db = openSqliteDatabase(join(directory, 'app.db'))
  migrate(db, migrationsDirectory)
  let profile: Profile = {
    id: 'google-user-1',
    email: 'social@example.com',
    emailVerified: true,
    name: 'Social Ada',
  }
  let provider: 'google' | 'facebook' = 'google'
  const server = startHttpServer(
    createApp(db, {
      oauth: oauthConfig(),
      oauthHttp: async (url, init) => mockHttp(profile, provider)(url, init),
    }),
  )
  let base = ''

  async function api(path: string, init: RequestInit & { cookie?: string } = {}): Promise<ApiResult> {
    const { cookie, ...rest } = init
    const headers = new Headers(rest.headers)
    if (rest.body !== undefined && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
    if (cookie) headers.set('cookie', cookie)
    const response = await fetch(`${base}${path}`, { ...rest, headers, redirect: 'manual' })
    const text = await response.text()
    let body: unknown = null
    if (text) {
      try {
        body = JSON.parse(text) as unknown
      } catch {
        body = text
      }
    }
    return {
      status: response.status,
      body,
      cookies: response.headers.getSetCookie(),
      location: response.headers.get('location'),
      headers: response.headers,
    }
  }

  before(async () => {
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, '127.0.0.1', () => resolve())
    })
    const address = server.address()
    if (address === null || typeof address === 'string') throw new Error('expected a tcp port')
    base = `http://127.0.0.1:${address.port}`
  })

  after(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()))
    })
    db.close()
    rmSync(directory, { recursive: true, force: true })
  })

  it('lists enabled providers and starts Google with state and PKCE', async () => {
    provider = 'google'
    const listed = await api('/api/auth/providers')
    assert.equal(listed.status, 200)
    assert.deepEqual(listed.body, { google: true, facebook: true })

    const started = await api('/api/auth/google/start?next=%2Fdashboard')
    assert.equal(started.status, 302)
    assert.ok(started.location)
    const redirect = new URL(started.location)
    assert.equal(redirect.origin, 'https://accounts.google.com')
    assert.equal(redirect.searchParams.get('redirect_uri'), `${PUBLIC_BASE}/api/auth/google/callback`)
    assert.equal(redirect.searchParams.get('code_challenge_method'), 'S256')
    assert.ok(redirect.searchParams.get('code_challenge'))
    assert.ok(redirect.searchParams.get('state'))
    assert.equal(redirect.searchParams.get('client_secret'), null)
    cookiePair(started.cookies, 'oauth_state')
  })

  it('creates a first-time social account only after a username is chosen', async () => {
    provider = 'google'
    profile = {
      id: 'google-user-new',
      email: 'new-social@example.com',
      emailVerified: true,
      name: 'New Social',
    }
    const started = await api('/api/auth/google/start?next=%2Ftimer')
    const state = new URL(started.location ?? '').searchParams.get('state')
    assert.ok(state)
    const callback = await api(`/api/auth/google/callback?code=google-code&state=${encodeURIComponent(state)}`, {
      cookie: cookiePair(started.cookies, 'oauth_state'),
    })
    assert.equal(callback.status, 302)
    assert.equal(callback.location, `${PUBLIC_BASE}/signup/username?next=%2Ftimer`)
    const pendingCookie = cookiePair(callback.cookies, 'oauth_pending')
    assert.equal(
      callback.cookies.some((cookie) => cookie.startsWith('session=') && !cookie.includes('Max-Age=0')),
      false,
    )

    const pending = await api('/api/auth/pending', { cookie: pendingCookie })
    assert.equal(pending.status, 200)
    const view = pending.body as { suggestedUsername?: string; provider?: string }
    assert.equal(view.provider, 'google')
    assert.equal(typeof view.suggestedUsername, 'string')
    assert.equal(JSON.stringify(pending.body).includes('new-social@example.com'), false)
    assert.equal(JSON.stringify(pending.body).includes('google-access'), false)

    const created = await api('/api/auth/complete', {
      method: 'POST',
      cookie: pendingCookie,
      body: JSON.stringify({ username: view.suggestedUsername }),
    })
    assert.equal(created.status, 201)
    const student = created.body as { username?: string; email?: string }
    assert.equal(student.username, view.suggestedUsername)
    assert.equal(student.email, 'new-social@example.com')
    const session = cookiePair(created.cookies, 'session')
    const me = await api('/api/me', { cookie: session })
    assert.equal(me.status, 200)

    const againStart = await api('/api/auth/google/start')
    const againState = new URL(againStart.location ?? '').searchParams.get('state')
    const again = await api(`/api/auth/google/callback?code=google-code&state=${encodeURIComponent(againState ?? '')}`, {
      cookie: cookiePair(againStart.cookies, 'oauth_state'),
    })
    assert.equal(again.status, 302)
    assert.equal(again.location, `${PUBLIC_BASE}/timer`)
    const againSession = cookiePair(again.cookies, 'session')
    assert.equal((await api('/api/me', { cookie: againSession })).status, 200)
  })

  it('links a verified Google email to the existing account and refuses an unverified match', async () => {
    provider = 'google'
    const created = await api('/api/signup', {
      method: 'POST',
      body: JSON.stringify({ username: 'linked_ada', email: 'linked@example.com', password: 'correct horse' }),
    })
    assert.equal(created.status, 201)
    const existingId = (created.body as { id: string }).id

    profile = {
      id: 'google-verified',
      email: 'Linked@Example.com',
      emailVerified: true,
      name: 'Linked Ada',
    }
    const started = await api('/api/auth/google/start?next=%2Fdashboard')
    const state = new URL(started.location ?? '').searchParams.get('state')
    const linked = await api(`/api/auth/google/callback?code=google-code&state=${encodeURIComponent(state ?? '')}`, {
      cookie: cookiePair(started.cookies, 'oauth_state'),
    })
    assert.equal(linked.location, `${PUBLIC_BASE}/dashboard`)
    const session = cookiePair(linked.cookies, 'session')
    const me = await api('/api/me', { cookie: session })
    assert.equal((me.body as { id?: string }).id, existingId)

    const other = await api('/api/signup', {
      method: 'POST',
      body: JSON.stringify({ username: 'unverified_ada', email: 'unverified@example.com', password: 'correct horse' }),
    })
    assert.equal(other.status, 201)
    profile = {
      id: 'google-unverified',
      email: 'unverified@example.com',
      emailVerified: false,
      name: 'Unverified',
    }
    const blockedStart = await api('/api/auth/google/start')
    const blockedState = new URL(blockedStart.location ?? '').searchParams.get('state')
    const blocked = await api(
      `/api/auth/google/callback?code=google-code&state=${encodeURIComponent(blockedState ?? '')}`,
      { cookie: cookiePair(blockedStart.cookies, 'oauth_state') },
    )
    assert.equal(blocked.location, `${PUBLIC_BASE}/login?oauth=failed`)
    assert.equal(
      blocked.cookies.some((cookie) => cookie.startsWith('session=') && !cookie.includes('Max-Age=0')),
      false,
    )
    assert.equal(JSON.stringify(blocked.body ?? '').toLowerCase().includes('exist'), false)
  })

  it('does not merge a Facebook email into an existing account', async () => {
    provider = 'facebook'
    const created = await api('/api/signup', {
      method: 'POST',
      body: JSON.stringify({ username: 'facebook_owner', email: 'facebook@example.com', password: 'correct horse' }),
    })
    assert.equal(created.status, 201)
    profile = {
      id: 'facebook-user-1',
      email: 'facebook@example.com',
      emailVerified: false,
      name: 'Facebook Owner',
    }
    const started = await api('/api/auth/facebook/start')
    assert.equal(started.status, 302)
    const redirect = new URL(started.location ?? '')
    assert.equal(redirect.searchParams.get('redirect_uri'), `${PUBLIC_BASE}/api/auth/facebook/callback`)
    assert.equal(redirect.searchParams.get('code_challenge_method'), 'S256')
    const state = redirect.searchParams.get('state')
    const callback = await api(`/api/auth/facebook/callback?code=facebook-code&state=${encodeURIComponent(state ?? '')}`, {
      cookie: cookiePair(started.cookies, 'oauth_state'),
    })
    assert.equal(callback.location, `${PUBLIC_BASE}/login?oauth=failed`)
  })

  it('rejects a callback whose state does not match the cookie', async () => {
    provider = 'google'
    const started = await api('/api/auth/google/start')
    const mismatched = await api('/api/auth/google/callback?code=google-code&state=aaaaaaaaaaaaaaaaaaaaaa', {
      cookie: cookiePair(started.cookies, 'oauth_state'),
    })
    assert.equal(mismatched.location, `${PUBLIC_BASE}/login?oauth=failed`)
  })

  it('keeps a taken social username on the form and does not leak the email', async () => {
    provider = 'google'
    profile = {
      id: 'google-user-taken',
      email: 'taken-social@example.com',
      emailVerified: true,
      name: 'Taken Social',
    }
    const signup = await api('/api/signup', {
      method: 'POST',
      body: JSON.stringify({ username: 'taken_social', email: 'other-taken@example.com', password: 'correct horse' }),
    })
    assert.equal(signup.status, 201)
    const started = await api('/api/auth/google/start')
    const state = new URL(started.location ?? '').searchParams.get('state')
    const callback = await api(`/api/auth/google/callback?code=google-code&state=${encodeURIComponent(state ?? '')}`, {
      cookie: cookiePair(started.cookies, 'oauth_state'),
    })
    const pendingCookie = cookiePair(callback.cookies, 'oauth_pending')
    const taken = await api('/api/auth/complete', {
      method: 'POST',
      cookie: pendingCookie,
      body: JSON.stringify({ username: 'Taken_Social' }),
    })
    assert.equal(taken.status, 409)
    assert.deepEqual(taken.body, {
      error: 'invalid',
      errors: { username: 'That username is already taken.' },
      message: 'Check the highlighted fields.',
    })
    assert.equal(JSON.stringify(taken.body).toLowerCase().includes('email'), false)
  })
})

describe('oauth disabled', { concurrency: false }, () => {
  const directory = mkdtempSync(join(tmpdir(), 'oauth-off-'))
  const db = openSqliteDatabase(join(directory, 'app.db'))
  migrate(db, migrationsDirectory)
  const server = startHttpServer(
    createApp(db, {
      oauth: { publicBaseUrl: PUBLIC_BASE, google: null, facebook: null },
    }),
  )
  let base = ''

  before(async () => {
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, '127.0.0.1', () => resolve())
    })
    const address = server.address()
    if (address === null || typeof address === 'string') throw new Error('expected a tcp port')
    base = `http://127.0.0.1:${address.port}`
  })

  after(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()))
    })
    db.close()
    rmSync(directory, { recursive: true, force: true })
  })

  it('hides providers and still allows username signup', async () => {
    const listed = await fetch(`${base}/api/auth/providers`)
    assert.deepEqual(await listed.json(), { google: false, facebook: false })
    const started = await fetch(`${base}/api/auth/google/start`, { redirect: 'manual' })
    assert.equal(started.status, 302)
    assert.equal(started.headers.get('location'), `${PUBLIC_BASE}/login?oauth=failed`)

    const created = await fetch(`${base}/api/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'local_only', email: 'local-only@example.com', password: 'correct horse' }),
    })
    assert.equal(created.status, 201)
    const login = await fetch(`${base}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'local_only', password: 'correct horse' }),
    })
    assert.equal(login.status, 200)
  })
})
