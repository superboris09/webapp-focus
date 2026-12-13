import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, describe, it } from 'node:test'

import { createApp } from '../app.js'
import { startHttpServer } from '../http/server.js'
import { migrate } from '../storage/migrate.js'
import { migrationsDirectory } from '../storage/paths.js'
import { openSqliteDatabase } from '../storage/sqlite.js'
import { LEADS_INVALID, SETTINGS_INVALID } from './domain.js'

type ApiResult = { status: number; body: unknown; cookies: string[] }

const directory = mkdtempSync(join(tmpdir(), 'webapp-transition-'))
const db = openSqliteDatabase(join(directory, 'app.db'))
migrate(db, migrationsDirectory)
const application = createApp(db)
const server = startHttpServer(application)
let base = ''

async function api(path: string, init: RequestInit & { cookie?: string } = {}): Promise<ApiResult> {
  const { cookie, ...rest } = init
  const headers = new Headers(rest.headers)
  if (rest.body !== undefined && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  if (cookie) headers.set('cookie', cookie)
  const response = await fetch(`${base}${path}`, { ...rest, headers })
  const text = await response.text()
  return {
    status: response.status,
    body: text ? (JSON.parse(text) as unknown) : null,
    cookies: response.headers.getSetCookie(),
  }
}

function cookiePair(cookies: string[]): string {
  const header = cookies[0]
  assert.ok(header)
  return header.split(';')[0] ?? ''
}

async function signup(username: string, email: string): Promise<string> {
  const created = await api('/api/signup', {
    method: 'POST',
    body: JSON.stringify({ username, email, password: 'correct horse' }),
  })
  assert.equal(created.status, 201)
  return cookiePair(created.cookies)
}

function record(body: unknown): Record<string, unknown> {
  assert.ok(body && typeof body === 'object' && !Array.isArray(body))
  return body as Record<string, unknown>
}

describe('transition warning http', { concurrency: false }, () => {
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

  it('requires a signed-in student', async () => {
    const missing = await api('/api/transition-warnings')
    assert.equal(missing.status, 401)
    assert.deepEqual(missing.body, { error: 'unauthenticated', message: 'Sign in to continue.' })
    const posted = await api('/api/transition-warnings', {
      method: 'PUT',
      body: JSON.stringify({ enabled: false, leadMinutes: [5], sound: false, backgroundNotifications: false }),
    })
    assert.equal(posted.status, 401)
  })

  it('starts from the default heads-up and keeps each student on their own row', async () => {
    const ada = await signup('heads_ada', 'heads-ada@example.com')
    const grace = await signup('heads_grace', 'heads-grace@example.com')

    const fresh = record(await api('/api/transition-warnings', { cookie: ada }).then((result) => {
      assert.equal(result.status, 200)
      return result.body
    }))
    assert.equal(fresh.enabled, true)
    assert.deepEqual(fresh.leadMinutes, [5, 1])
    assert.equal(fresh.sound, false)
    assert.equal(fresh.backgroundNotifications, false)
    assert.equal(fresh.stored, false)
    assert.equal(fresh.updatedAt, null)

    const saved = await api('/api/transition-warnings', {
      method: 'PUT',
      cookie: ada,
      body: JSON.stringify({
        enabled: true,
        leadMinutes: [10, 1],
        sound: true,
        backgroundNotifications: true,
        studentId: 'grace-should-not-own-this',
      }),
    })
    assert.equal(saved.status, 200)
    const adaView = record(saved.body)
    assert.equal(adaView.stored, true)
    assert.deepEqual(adaView.leadMinutes, [10, 1])
    assert.equal(adaView.sound, true)
    assert.equal(adaView.backgroundNotifications, true)
    assert.equal(typeof adaView.updatedAt, 'string')

    const graceView = record((await api('/api/transition-warnings', { cookie: grace })).body)
    assert.equal(graceView.stored, false)
    assert.deepEqual(graceView.leadMinutes, [5, 1])
    assert.equal(graceView.sound, false)
    assert.equal(graceView.backgroundNotifications, false)

    const again = record((await api('/api/transition-warnings', { cookie: ada })).body)
    assert.deepEqual(again.leadMinutes, [10, 1])
    assert.equal(again.updatedAt, adaView.updatedAt)

    const updated = record(
      (
        await api('/api/transition-warnings', {
          method: 'PUT',
          cookie: ada,
          body: JSON.stringify({
            enabled: false,
            leadMinutes: [2],
            sound: false,
            backgroundNotifications: false,
          }),
        })
      ).body,
    )
    assert.equal(updated.enabled, false)
    assert.deepEqual(updated.leadMinutes, [2])
    assert.equal(updated.sound, false)
    assert.notEqual(updated.updatedAt, adaView.updatedAt)

    const graceAfter = record((await api('/api/transition-warnings', { cookie: grace })).body)
    assert.equal(graceAfter.stored, false)
    assert.deepEqual(graceAfter.leadMinutes, [5, 1])
  })

  it('rejects an invalid body and a method other than read or save', async () => {
    const ada = await signup('heads_invalid', 'heads-invalid@example.com')
    const badLead = await api('/api/transition-warnings', {
      method: 'PUT',
      cookie: ada,
      body: JSON.stringify({ enabled: true, leadMinutes: [3], sound: false, backgroundNotifications: false }),
    })
    assert.equal(badLead.status, 400)
    assert.deepEqual(badLead.body, { error: 'invalid_body', message: LEADS_INVALID })

    const badFlag = await api('/api/transition-warnings', {
      method: 'PUT',
      cookie: ada,
      body: JSON.stringify({ enabled: 'yes', leadMinutes: [5], sound: false, backgroundNotifications: false }),
    })
    assert.equal(badFlag.status, 400)
    assert.deepEqual(badFlag.body, { error: 'invalid_body', message: SETTINGS_INVALID })

    const empty = await api('/api/transition-warnings', {
      method: 'PUT',
      cookie: ada,
      body: JSON.stringify({ enabled: true, leadMinutes: [], sound: false, backgroundNotifications: true }),
    })
    assert.equal(empty.status, 400)
    assert.equal(record(empty.body).message, LEADS_INVALID)

    const duplicate = await api('/api/transition-warnings', {
      method: 'PUT',
      cookie: ada,
      body: JSON.stringify({ enabled: true, leadMinutes: [5, 5], sound: false, backgroundNotifications: false }),
    })
    assert.equal(duplicate.status, 400)

    const broken = await api('/api/transition-warnings', {
      method: 'PUT',
      cookie: ada,
      body: '{',
    })
    assert.equal(broken.status, 400)
    assert.equal(record(broken.body).message, SETTINGS_INVALID)

    const removed = await api('/api/transition-warnings', { method: 'DELETE', cookie: ada })
    assert.equal(removed.status, 405)
    const posted = await api('/api/transition-warnings', {
      method: 'POST',
      cookie: ada,
      body: JSON.stringify({ enabled: true, leadMinutes: [5], sound: false, backgroundNotifications: false }),
    })
    assert.equal(posted.status, 405)

    const stillDefault = record((await api('/api/transition-warnings', { cookie: ada })).body)
    assert.equal(stillDefault.stored, false)
    assert.deepEqual(stillDefault.leadMinutes, [5, 1])
  })
})
