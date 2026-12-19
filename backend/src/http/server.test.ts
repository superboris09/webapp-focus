import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, describe, it } from 'node:test'

import { createApp } from '../app.js'
import { MemoryStudyTimeRepository, createFocusSessions, createPlanning, mintFocusCredentials } from '../planning/index.js'
import { SqliteFocusSessionRepository } from '../planning/sqlite-repository.js'
import { migrate } from '../storage/migrate.js'
import { migrationsDirectory } from '../storage/paths.js'
import { openSqliteDatabase } from '../storage/sqlite.js'
import { startHttpServer } from './server.js'

type ApiResult = {
  status: number
  body: unknown
  cookies: string[]
  headers: Headers
}

const directory = mkdtempSync(join(tmpdir(), 'webapp-http-'))
const dbPath = join(directory, 'app.db')
const db = openSqliteDatabase(dbPath)
migrate(db, migrationsDirectory)
const server = startHttpServer(createApp(db))
let base = ''

async function api(path: string, init: RequestInit & { cookie?: string } = {}): Promise<ApiResult> {
  const { cookie, ...rest } = init
  const headers = new Headers(rest.headers)
  if (rest.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  if (cookie) headers.set('cookie', cookie)
  const response = await fetch(`${base}${path}`, { ...rest, headers })
  const text = await response.text()
  return {
    status: response.status,
    body: text ? (JSON.parse(text) as unknown) : null,
    cookies: response.headers.getSetCookie(),
    headers: response.headers,
  }
}

function cookiePair(cookies: string[]): string {
  const header = cookies[0]
  assert.ok(header)
  const parts = header.split(';').map((part) => part.trim())
  const pair = parts[0]
  assert.ok(pair)
  assert.ok(parts.includes('HttpOnly'))
  assert.ok(parts.includes('SameSite=Lax'))
  assert.ok(parts.includes('Path=/'))
  assert.equal(parts.includes('Secure'), false)
  return pair
}

function cookieFlags(cookies: string[]): string[] {
  const header = cookies[0]
  assert.ok(header)
  return header
    .split(';')
    .map((part) => part.trim())
    .slice(1)
    .sort()
}

function studentOf(body: unknown): { id: string; username: string; email: string } {
  assert.ok(body && typeof body === 'object')
  const student = body as { id?: unknown; username?: unknown; email?: unknown; password?: unknown }
  assert.equal(student.password, undefined)
  assert.equal('passwordHash' in student, false)
  if (typeof student.id !== 'string' || typeof student.username !== 'string' || typeof student.email !== 'string') {
    assert.fail('student response was missing id, username, or email')
  }
  return { id: student.id, username: student.username, email: student.email }
}

describe('http api', { concurrency: false }, () => {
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

  it('keeps health and does not allow credentialed CORS', async () => {
    const health = await api('/health')
    assert.equal(health.status, 200)
    assert.deepEqual(health.body, { ok: true })
    const apiHealth = await api('/api/health')
    assert.equal(apiHealth.status, 200)
    assert.deepEqual(apiHealth.body, { status: 'ok' })
    assert.equal((await api('/api/health', { method: 'POST' })).status, 405)

    assert.equal(apiHealth.headers.get('x-content-type-options'), 'nosniff')
    assert.equal(apiHealth.headers.get('referrer-policy'), 'strict-origin-when-cross-origin')
    assert.equal(apiHealth.headers.get('x-frame-options'), 'DENY')
    assert.match(apiHealth.headers.get('content-security-policy') ?? '', /frame-ancestors 'none'/)

    const options = await api('/api/signup', { method: 'OPTIONS' })
    assert.equal(options.status, 204)
    assert.equal(options.headers.get('access-control-allow-origin'), 'http://127.0.0.1:5173')
    assert.equal(options.headers.get('access-control-allow-credentials'), null)
  })

  it('signs up, reads me, logs in, and logs out with a session cookie', async () => {
    const created = await api('/api/signup', {
      method: 'POST',
      body: JSON.stringify({
        username: '  ada_lovelace  ',
        email: '  Ada@Example.com ',
        password: 'correct horse',
        confirm: 'ignored',
      }),
    })
    assert.equal(created.status, 201)
    const student = studentOf(created.body)
    assert.equal(student.username, 'ada_lovelace')
    assert.equal(student.email, 'Ada@Example.com')
    const cookie = cookiePair(created.cookies)

    const me = await api('/api/me', { cookie })
    assert.equal(me.status, 200)
    assert.deepEqual(studentOf(me.body), student)

    const missing = await api('/api/me')
    assert.equal(missing.status, 401)
    assert.deepEqual(missing.body, {
      error: 'unauthenticated',
      errors: {},
      message: 'Sign in to continue.',
    })

    const loggedIn = await api('/api/login', {
      method: 'POST',
      cookie,
      body: JSON.stringify({ email: 'ada@example.com', password: 'correct horse' }),
    })
    assert.equal(loggedIn.status, 200)
    assert.deepEqual(studentOf(loggedIn.body), student)
    const nextCookie = cookiePair(loggedIn.cookies)
    assert.notEqual(nextCookie, cookie)
    assert.equal((await api('/api/me', { cookie })).status, 401)
    assert.deepEqual(studentOf((await api('/api/me', { cookie: nextCookie })).body), student)

    const loggedOut = await api('/api/logout', { method: 'POST', cookie: nextCookie })
    assert.equal(loggedOut.status, 200)
    assert.deepEqual(loggedOut.body, { ok: true })
    assert.match(loggedOut.cookies[0] ?? '', /Max-Age=0/)
    assert.equal((await api('/api/me', { cookie: nextCookie })).status, 401)
  })

  it('returns field errors for invalid signup and a form message for a bad login', async () => {
    const invalid = await api('/api/signup', {
      method: 'POST',
      body: JSON.stringify({ username: 'no', email: 'a@b..c', password: 'short' }),
    })
    assert.equal(invalid.status, 400)
    assert.deepEqual(invalid.body, {
      error: 'invalid',
      errors: {
        username: 'Use at least 3 characters.',
        email: 'Enter an email address with a name and a domain.',
        password: 'Use at least 8 characters.',
      },
      message: 'Check the highlighted fields.',
    })
    assert.equal(invalid.cookies.length, 0)

    const created = await api('/api/signup', {
      method: 'POST',
      body: JSON.stringify({ username: 'taken_name', email: 'taken@example.com', password: 'correct horse' }),
    })
    assert.equal(created.status, 201)

    const taken = await api('/api/signup', {
      method: 'POST',
      body: JSON.stringify({ username: 'Taken_Name', email: 'other@example.com', password: 'correct horse' }),
    })
    assert.equal(taken.status, 409)
    assert.deepEqual(taken.body, {
      error: 'invalid',
      errors: { username: 'That username is already taken.' },
      message: 'Check the highlighted fields.',
    })

    const malformed = await api('/api/login', {
      method: 'POST',
      body: '{',
    })
    assert.equal(malformed.status, 400)
    assert.deepEqual(malformed.body, {
      error: 'invalid',
      errors: {},
      message: 'Check the highlighted fields.',
    })

    const fresh = await api('/api/signup', {
      method: 'POST',
      body: JSON.stringify({ username: 'brand_new', email: 'brand-new@example.com', password: 'correct horse' }),
    })
    assert.equal(fresh.status, 201)
    const sameEmail = await api('/api/signup', {
      method: 'POST',
      body: JSON.stringify({ username: 'ada_two', email: 'Taken@Example.com', password: 'correct horse' }),
    })
    assert.equal(sameEmail.status, fresh.status)
    const echoed = studentOf(sameEmail.body)
    const createdStudent = studentOf(fresh.body)
    assert.equal(echoed.username, 'ada_two')
    assert.equal(echoed.email, 'Taken@Example.com')
    assert.notEqual(echoed.id, createdStudent.id)
    assert.equal(JSON.stringify(sameEmail.body).includes('already exists'), false)
    assert.deepEqual(cookieFlags(sameEmail.cookies), cookieFlags(fresh.cookies))
    assert.equal((await api('/api/me', { cookie: cookiePair(sameEmail.cookies) })).status, 401)
    const freshCookie = cookiePair(fresh.cookies)
    assert.equal((await api('/api/me', { cookie: freshCookie })).status, 200)
    const whileSignedIn = await api('/api/signup', {
      method: 'POST',
      cookie: freshCookie,
      body: JSON.stringify({ username: 'ada_three', email: 'Taken@Example.com', password: 'correct horse' }),
    })
    assert.equal(whileSignedIn.status, 201)
    assert.equal(whileSignedIn.cookies.length, 0)
    assert.equal(JSON.stringify(whileSignedIn.body).includes('already exists'), false)
    assert.equal((await api('/api/me', { cookie: freshCookie })).status, 200)

    const rejected = await api('/api/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'ada@example.com', password: ' ' }),
    })
    assert.equal(rejected.status, 401)
    assert.deepEqual(rejected.body, {
      error: 'invalid',
      errors: {},
      message: 'The email or password does not match an account.',
    })
    assert.equal(rejected.cookies.length, 0)

    const emptyPassword = await api('/api/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'ada@example.com', password: '' }),
    })
    assert.equal(emptyPassword.status, 400)
    assert.equal((emptyPassword.body as { errors?: { password?: string } }).errors?.password, 'Enter your password.')

    const longPassword = await api('/api/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'ada@example.com', password: 'a'.repeat(129) }),
    })
    assert.equal(longPassword.status, 400)
    assert.equal(
      (longPassword.body as { errors?: { password?: string } }).errors?.password,
      'Use 128 characters or fewer.',
    )
  })

  it('keeps an untrimmed signup password and still allows a short login password shape', async () => {
    const created = await api('/api/signup', {
      method: 'POST',
      body: JSON.stringify({ username: 'spaced_pw', email: 'spaced@example.com', password: ' 1234567' }),
    })
    assert.equal(created.status, 201)
    const cookie = cookiePair(created.cookies)
    const wrong = await api('/api/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'spaced@example.com', password: '1234567' }),
    })
    assert.equal(wrong.status, 401)
    const right = await api('/api/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'spaced@example.com', password: ' 1234567' }),
    })
    assert.equal(right.status, 200)
    assert.equal((await api('/api/me', { cookie })).status, 200)
  })

  it('keeps focus-session JSON compatible, caps duration at 99:59:59, and stops idempotently', async () => {
    const created = await api('/api/focus-sessions', {
      method: 'POST',
      body: JSON.stringify({ durationSeconds: 30 }),
    })
    assert.equal(created.status, 201)
    const started = created.body as {
      id?: unknown
      durationSeconds?: unknown
      startedAt?: unknown
      status?: unknown
    }
    assert.equal(typeof started.id, 'string')
    assert.deepEqual(Object.keys(started).sort(), ['durationSeconds', 'id', 'mode', 'startedAt', 'status'])
    assert.equal(started.durationSeconds, 30)
    assert.equal(started.status, 'running')
    assert.equal((started as { mode?: unknown }).mode, 'work')

    const read = await api(`/api/focus-sessions/${encodeURIComponent(String(started.id))}`)
    assert.equal(read.status, 200)
    assert.deepEqual(Object.keys(read.body as object).sort(), [
      'durationSeconds',
      'id',
      'mode',
      'remainingSeconds',
      'startedAt',
      'status',
    ])

    const firstStop = await api(`/api/focus-sessions/${encodeURIComponent(String(started.id))}/stop`, {
      method: 'POST',
    })
    const secondStop = await api(`/api/focus-sessions/${encodeURIComponent(String(started.id))}/stop`, {
      method: 'POST',
    })
    assert.equal(firstStop.status, 200)
    assert.equal(secondStop.status, 200)
    assert.deepEqual(secondStop.body, firstStop.body)
    assert.deepEqual(Object.keys(firstStop.body as object).sort(), ['elapsedSeconds', 'id', 'mode', 'status'])
    assert.equal((firstStop.body as { status?: string }).status, 'stopped')
    assert.equal((firstStop.body as { mode?: string }).mode, 'work')
    assert.equal(typeof (firstStop.body as { elapsedSeconds?: unknown }).elapsedSeconds, 'number')

    const day = await api('/api/focus-sessions', {
      method: 'POST',
      body: JSON.stringify({ durationSeconds: 86_401 }),
    })
    assert.equal(day.status, 201)
    const longest = await api('/api/focus-sessions', {
      method: 'POST',
      body: JSON.stringify({ durationSeconds: 359_999 }),
    })
    assert.equal(longest.status, 201)
    const tooLong = await api('/api/focus-sessions', {
      method: 'POST',
      body: JSON.stringify({ durationSeconds: 360_000 }),
    })
    assert.equal(tooLong.status, 400)
    assert.deepEqual(tooLong.body, { error: 'invalid_body' })
  })

  it('attaches a focus session to the signed-in student and still allows an anonymous timer', async () => {
    const owner = await api('/api/signup', {
      method: 'POST',
      body: JSON.stringify({ username: 'owner_one', email: 'owner@example.com', password: 'long-enough' }),
    })
    const other = await api('/api/signup', {
      method: 'POST',
      body: JSON.stringify({ username: 'other_one', email: 'other-student@example.com', password: 'long-enough' }),
    })
    const ownerCookie = cookiePair(owner.cookies)
    const otherCookie = cookiePair(other.cookies)

    const owned = await api('/api/focus-sessions', {
      method: 'POST',
      cookie: ownerCookie,
      body: JSON.stringify({ durationSeconds: 20 }),
    })
    assert.equal(owned.status, 201)
    const ownedId = (owned.body as { id: string }).id
    assert.equal(Object.hasOwn(owned.body as object, 'studentId'), false)

    assert.equal((await api(`/api/focus-sessions/${ownedId}`)).status, 404)
    assert.equal((await api(`/api/focus-sessions/${ownedId}`, { cookie: otherCookie })).status, 404)
    assert.equal(
      (await api(`/api/focus-sessions/${ownedId}/stop`, { method: 'POST', cookie: otherCookie })).status,
      404,
    )
    assert.equal((await api(`/api/focus-sessions/${ownedId}`, { cookie: ownerCookie })).status, 200)
    const stopped = await api(`/api/focus-sessions/${ownedId}/stop`, { method: 'POST', cookie: ownerCookie })
    const stoppedAgain = await api(`/api/focus-sessions/${ownedId}/stop`, { method: 'POST', cookie: ownerCookie })
    assert.equal(stopped.status, 200)
    assert.deepEqual(stoppedAgain.body, stopped.body)

    const anon = await api('/api/focus-sessions', {
      method: 'POST',
      cookie: 'session=not-a-valid-session-token',
      body: JSON.stringify({ durationSeconds: 15 }),
    })
    assert.equal(anon.status, 201)
    const anonId = (anon.body as { id: string }).id
    assert.equal((await api(`/api/focus-sessions/${anonId}`)).status, 200)
    assert.equal((await api(`/api/focus-sessions/${anonId}/stop`, { method: 'POST' })).status, 200)
    assert.equal((await api(`/api/focus-sessions/${anonId}/stop`, { method: 'POST', cookie: ownerCookie })).status, 200)
  })

  it('lists a signed-in student’s week or month and reloads that history from disk', async () => {
    const missing = await api('/api/focus-sessions')
    assert.equal(missing.status, 400)
    assert.deepEqual(missing.body, { error: 'invalid_query' })
    const badRange = await api('/api/focus-sessions?range=year')
    assert.equal(badRange.status, 400)
    assert.deepEqual(badRange.body, { error: 'invalid_query' })
    assert.deepEqual((await api('/api/focus-sessions?range=week')).body, { sessions: [] })

    const invalidMode = await api('/api/focus-sessions', {
      method: 'POST',
      body: JSON.stringify({ durationSeconds: 20, mode: 'break' }),
    })
    assert.equal(invalidMode.status, 400)
    assert.deepEqual(invalidMode.body, { error: 'invalid_body' })

    const owner = await api('/api/signup', {
      method: 'POST',
      body: JSON.stringify({ username: 'history_owner', email: 'history@example.com', password: 'long-enough' }),
    })
    const other = await api('/api/signup', {
      method: 'POST',
      body: JSON.stringify({ username: 'history_other', email: 'history-other@example.com', password: 'long-enough' }),
    })
    const ownerCookie = cookiePair(owner.cookies)
    const otherCookie = cookiePair(other.cookies)
    const ownerId = studentOf(owner.body).id

    const pause = await api('/api/focus-sessions', {
      method: 'POST',
      cookie: ownerCookie,
      body: JSON.stringify({ durationSeconds: 12, mode: 'pause' }),
    })
    assert.equal(pause.status, 201)
    const pauseId = (pause.body as { id: string; mode?: string }).id
    assert.equal((pause.body as { mode?: string }).mode, 'pause')

    const anon = await api('/api/focus-sessions', {
      method: 'POST',
      body: JSON.stringify({ durationSeconds: 8 }),
    })
    const anonId = (anon.body as { id: string }).id

    const listed = await api('/api/focus-sessions?range=week', { cookie: ownerCookie })
    assert.equal(listed.status, 200)
    const sessions = (listed.body as { sessions?: unknown }).sessions
    assert.ok(Array.isArray(sessions))
    const row = sessions.find((item) => (item as { id?: string }).id === pauseId) as {
      id: string
      mode: string
      durationSeconds: number
      elapsedSeconds: number
      startedAt: string
      stoppedAt: string | null
      status: string
    }
    assert.ok(row)
    assert.deepEqual(Object.keys(row).sort(), [
      'durationSeconds',
      'elapsedSeconds',
      'id',
      'mode',
      'startedAt',
      'status',
      'stoppedAt',
    ])
    assert.equal(row.mode, 'pause')
    assert.equal(row.durationSeconds, 12)
    assert.equal(row.status, 'running')
    assert.equal(row.stoppedAt, null)
    assert.equal(typeof row.elapsedSeconds, 'number')
    assert.equal(
      sessions.some((item) => (item as { id?: string }).id === anonId),
      false,
    )

    const otherList = await api('/api/focus-sessions?range=month', { cookie: otherCookie })
    assert.equal(
      ((otherList.body as { sessions?: { id: string }[] }).sessions ?? []).some((item) => item.id === pauseId),
      false,
    )

    const stopped = await api(`/api/focus-sessions/${pauseId}/stop`, { method: 'POST', cookie: ownerCookie })
    assert.equal((stopped.body as { mode?: string }).mode, 'pause')
    const afterStop = await api('/api/focus-sessions?range=month', { cookie: ownerCookie })
    const stoppedRow = ((afterStop.body as { sessions: { id: string; status: string; stoppedAt: string | null }[] }).sessions).find(
      (item) => item.id === pauseId,
    )
    assert.equal(stoppedRow?.status, 'stopped')
    assert.equal(typeof stoppedRow?.stoppedAt, 'string')

    const reopened = openSqliteDatabase(dbPath)
    const fromDisk = createFocusSessions(new SqliteFocusSessionRepository(reopened)).listFocusSessions(
      'week',
      ownerId,
    )
    reopened.close()
    assert.equal(fromDisk.some((item) => item.id === pauseId && item.mode === 'pause' && item.status === 'stopped'), true)
    assert.equal(fromDisk.some((item) => item.id === anonId), false)
  })
})

describe('focus session capabilities over HTTP', { concurrency: false }, () => {
  const directory = mkdtempSync(join(tmpdir(), 'webapp-capability-'))
  const database = openSqliteDatabase(join(directory, 'app.db'))
  migrate(database, migrationsDirectory)
  const server = startHttpServer(createApp(database))
  let root = ''

  before(async () => {
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, '127.0.0.1', () => resolve())
    })
    const address = server.address()
    if (address === null || typeof address === 'string') throw new Error('expected a tcp port')
    root = `http://127.0.0.1:${address.port}`
  })

  after(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()))
    })
    database.close()
    rmSync(directory, { recursive: true, force: true })
  })

  async function call(path: string, init: RequestInit & { cookie?: string } = {}) {
    const headers = new Headers(init.headers)
    if (init.body !== undefined && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
    if (init.cookie) headers.set('cookie', init.cookie)
    const { cookie: _cookie, ...rest } = init
    const response = await fetch(`${root}${path}`, { ...rest, headers })
    const text = await response.text()
    return {
      status: response.status,
      body: text ? (JSON.parse(text) as Record<string, unknown>) : {},
      cookies: response.headers.getSetCookie(),
      headers: response.headers,
    }
  }

  function stop(id: string, capability?: string, cookie?: string) {
    const init: RequestInit & { cookie?: string } = { method: 'POST' }
    if (cookie !== undefined) init.cookie = cookie
    if (capability !== undefined) init.headers = { 'Focus-Capability': capability }
    return call(`/api/focus-sessions/${id}/stop`, init)
  }

  function read(id: string, capability?: string, cookie?: string) {
    const init: RequestInit & { cookie?: string } = {}
    if (cookie !== undefined) init.cookie = cookie
    if (capability !== undefined) init.headers = { 'Focus-Capability': capability }
    return call(`/api/focus-sessions/${id}`, init)
  }

  function create(body: Record<string, unknown>, cookie?: string) {
    const init: RequestInit & { cookie?: string } = { method: 'POST', body: JSON.stringify(body) }
    if (cookie !== undefined) init.cookie = cookie
    return call('/api/focus-sessions', init)
  }

  async function flood(id: string, count: number) {
    for (let i = 0; i < count; i += 1) {
      const foreign = mintFocusCredentials()
      const flooded = await stop(id, foreign.capability)
      assert.equal(flooded.status, 404)
    }
  }

  it('requires the create capability and still hides an owned row from another student', async () => {
    const owner = mintFocusCredentials()
    const other = mintFocusCredentials()
    const created = await create({ durationSeconds: 30, mode: 'pause', ...owner })
    assert.equal(created.status, 201)
    assert.equal(created.body.capability, owner.capability)
    assert.equal(created.body.mode, 'pause')
    assert.equal((await read(owner.id)).status, 404)
    assert.equal((await read(owner.id, other.capability)).status, 404)
    assert.equal((await stop(owner.id, other.capability)).status, 404)
    const seen = await read(owner.id, owner.capability)
    assert.equal(seen.status, 200)
    assert.equal(seen.body.status, 'running')
    assert.equal('capability' in seen.body, false)

    const signup = await call('/api/signup', {
      method: 'POST',
      body: JSON.stringify({ username: 'cap_owner', email: 'cap-owner@example.com', password: 'long-enough' }),
    })
    const stranger = await call('/api/signup', {
      method: 'POST',
      body: JSON.stringify({ username: 'cap_other', email: 'cap-other@example.com', password: 'long-enough' }),
    })
    const ownerCookie = cookiePair(signup.cookies)
    const strangerCookie = cookiePair(stranger.cookies)
    const ownedCredentials = mintFocusCredentials()
    const owned = await create({ durationSeconds: 12, ...ownedCredentials }, ownerCookie)
    assert.equal(owned.status, 201)
    assert.equal((await read(ownedCredentials.id, ownedCredentials.capability)).status, 404)
    assert.equal((await read(ownedCredentials.id, ownedCredentials.capability, strangerCookie)).status, 404)
    assert.equal((await read(ownedCredentials.id, undefined, ownerCookie)).status, 404)
    assert.equal((await read(ownedCredentials.id, ownedCredentials.capability, ownerCookie)).status, 200)
    const listed = await call('/api/focus-sessions?range=week', { cookie: ownerCookie })
    const sessions = listed.body.sessions as Array<{ id: string }>
    const row = sessions.find((item) => item.id === ownedCredentials.id)
    assert.ok(row)
    assert.equal('capability' in row, false)
  })

  it('cancels the owner create after a foreign flood, in either order', async () => {
    const cap = 2_000
    const first = mintFocusCredentials()
    await flood(first.id, cap)
    assert.equal((await stop(first.id, first.capability)).status, 404)
    assert.equal((await create({ durationSeconds: 30, ...first })).status, 409)
    assert.equal((await create({ durationSeconds: 30, ...first })).body.error, 'cancelled')
    assert.equal((await read(first.id, first.capability)).status, 404)

    const second = mintFocusCredentials()
    await flood(second.id, cap)
    const open = await create({ durationSeconds: 30, ...second })
    assert.equal(open.status, 201)
    assert.equal((await read(second.id, second.capability)).status, 200)
    assert.equal((await read(second.id, second.capability)).body.status, 'running')

    const third = mintFocusCredentials()
    assert.equal((await stop(third.id, third.capability)).status, 404)
    await flood(third.id, cap)
    assert.equal((await create({ durationSeconds: 30, ...third })).body.error, 'cancelled')
    assert.equal((await read(third.id, third.capability)).status, 404)
  })

  it('cancels A and B independently and leaves an unstopped id running', async () => {
    const a = mintFocusCredentials()
    const b = mintFocusCredentials()
    assert.equal((await stop(a.id, a.capability)).status, 404)
    assert.equal((await stop(b.id, b.capability)).status, 404)
    assert.equal((await create({ durationSeconds: 30, ...a })).body.error, 'cancelled')
    assert.equal((await read(a.id, a.capability)).status, 404)
    assert.equal((await create({ durationSeconds: 30, ...b })).body.error, 'cancelled')

    const earlyB = mintFocusCredentials()
    const earlyA = mintFocusCredentials()
    assert.equal((await stop(earlyB.id, earlyB.capability)).status, 404)
    assert.equal((await stop(earlyA.id, earlyA.capability)).status, 404)
    assert.equal((await create({ durationSeconds: 30, ...earlyA })).body.error, 'cancelled')
    assert.equal((await read(earlyA.id, earlyA.capability)).status, 404)

    const onlyB = mintFocusCredentials()
    const onlyA = mintFocusCredentials()
    assert.equal((await stop(onlyB.id, onlyB.capability)).status, 404)
    const created = await create({ durationSeconds: 30, ...onlyA })
    assert.equal(created.status, 201)
    assert.equal((await read(onlyA.id, onlyA.capability)).status, 200)
    assert.equal((await read(onlyA.id, onlyA.capability)).body.status, 'running')
  })

  it('advertises Focus-Capability on the preflight', async () => {
    const response = await call('/api/focus-sessions', { method: 'OPTIONS' })
    assert.equal(response.status, 204)
    assert.match(response.headers.get('access-control-allow-headers') ?? '', /Focus-Capability/)
  })
})

describe('rate-limited cancellation stops', { concurrency: false }, () => {
  const directory = mkdtempSync(join(tmpdir(), 'webapp-cancel-rate-'))
  const database = openSqliteDatabase(join(directory, 'app.db'))
  migrate(database, migrationsDirectory)
  const server = startHttpServer({
    ...createApp(database),
    planning: createPlanning(new SqliteFocusSessionRepository(database), new MemoryStudyTimeRepository(), {
      limits: { maxCancellationInsertsPerWindow: 1 },
    }),
  })
  let root = ''

  before(async () => {
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, '127.0.0.1', () => resolve())
    })
    const address = server.address()
    if (address === null || typeof address === 'string') throw new Error('expected a tcp port')
    root = `http://127.0.0.1:${address.port}`
  })

  after(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()))
    })
    database.close()
    rmSync(directory, { recursive: true, force: true })
  })

  async function post(path: string, capability?: string, body?: unknown) {
    const headers = new Headers({ 'Content-Type': 'application/json' })
    if (capability) headers.set('Focus-Capability', capability)
    const response = await fetch(`${root}${path}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body ?? {}),
    })
    return { status: response.status, body: (await response.json()) as { error?: string; status?: string } }
  }

  it('returns 429 for a new capability and still cancels the one already stored', async () => {
    const owner = mintFocusCredentials()
    const foreign = mintFocusCredentials()
    const first = await post(`/api/focus-sessions/${owner.id}/stop`, owner.capability)
    assert.equal(first.status, 404)
    const again = await post(`/api/focus-sessions/${owner.id}/stop`, owner.capability)
    assert.equal(again.status, 404)
    const limited = await post(`/api/focus-sessions/${owner.id}/stop`, foreign.capability)
    assert.equal(limited.status, 429)
    assert.equal(limited.body.error, 'rate_limited')
    const late = await post('/api/focus-sessions', undefined, { durationSeconds: 30, ...owner })
    assert.equal(late.status, 409)
    assert.equal(late.body.error, 'cancelled')
    const untouched = mintFocusCredentials()
    const created = await post('/api/focus-sessions', undefined, { durationSeconds: 30, ...untouched })
    assert.equal(created.status, 201)
    assert.equal(created.body.status, 'running')
  })
})
