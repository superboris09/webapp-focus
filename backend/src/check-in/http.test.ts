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
import { ENERGY_REQUIRED, MAX_NOTE_LENGTH, MOOD_INVALID, NOTE_TOO_LONG } from './domain.js'

type ApiResult = { status: number; body: unknown; cookies: string[] }

type CheckIn = {
  id: string
  energy: string
  mood: string | null
  note: string | null
  createdAt: string
  updatedAt: string
}

const directory = mkdtempSync(join(tmpdir(), 'webapp-check-in-'))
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

function checkIn(body: unknown): CheckIn {
  assert.ok(body && typeof body === 'object')
  const item = body as Partial<CheckIn>
  assert.equal(typeof item.id, 'string')
  assert.equal(typeof item.energy, 'string')
  assert.equal(typeof item.createdAt, 'string')
  assert.equal(typeof item.updatedAt, 'string')
  assert.equal(item.updatedAt.length > 0, true)
  return item as CheckIn
}

function itemsOf(body: unknown): CheckIn[] {
  assert.ok(body && typeof body === 'object' && Array.isArray((body as { items?: unknown }).items))
  return (body as { items: unknown[] }).items.map((item) => checkIn(item))
}

describe('check-in http', { concurrency: false }, () => {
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
    const missing = await api('/api/check-ins')
    assert.equal(missing.status, 401)
    assert.deepEqual(missing.body, {
      error: 'unauthenticated',
      message: 'Sign in to continue.',
    })
    const posted = await api('/api/check-ins', {
      method: 'POST',
      body: JSON.stringify({ energy: 'low' }),
    })
    assert.equal(posted.status, 401)
  })

  it('creates, lists newest first, and updates the same id without a second row', async () => {
    const ada = await signup('check_ada', 'check-ada@example.com')
    const olderAt = new Date(Date.now() - 60_000).toISOString()
    const newerAt = new Date().toISOString()

    const older = await api('/api/check-ins', {
      method: 'POST',
      cookie: ada,
      body: JSON.stringify({ energy: 'low', createdAt: olderAt }),
    })
    assert.equal(older.status, 201)
    const first = checkIn(older.body)
    assert.equal(first.energy, 'low')
    assert.equal(first.mood, null)
    assert.equal(first.note, null)
    assert.equal(first.createdAt, new Date(olderAt).toISOString())

    const newer = await api('/api/check-ins', {
      method: 'POST',
      cookie: ada,
      body: JSON.stringify({ energy: 'great', mood: 'calm', note: '  ready  ', createdAt: newerAt }),
    })
    assert.equal(newer.status, 201)
    const second = checkIn(newer.body)
    assert.equal(second.energy, 'great')
    assert.equal(second.mood, 'calm')
    assert.equal(second.note, 'ready')

    const listed = itemsOf((await api('/api/check-ins', { cookie: ada })).body)
    assert.deepEqual(
      listed.map((item) => item.energy),
      ['great', 'low'],
    )

    const updated = await api('/api/check-ins', {
      method: 'POST',
      cookie: ada,
      body: JSON.stringify({ id: second.id, energy: 'okay', mood: 'steady', note: 'still here' }),
    })
    assert.equal(updated.status, 200)
    const edited = checkIn(updated.body)
    assert.equal(edited.id, second.id)
    assert.equal(edited.energy, 'okay')
    assert.equal(edited.mood, 'steady')
    assert.equal(edited.note, 'still here')
    assert.equal(edited.createdAt, second.createdAt)

    const again = itemsOf((await api('/api/check-ins', { cookie: ada })).body)
    assert.equal(again.filter((item) => item.id === second.id).length, 1)
    assert.equal(again.length, 2)
  })

  it('keeps one student from reading or taking another student id', async () => {
    const ada = await signup('check_owner', 'check-owner@example.com')
    const grace = await signup('check_grace', 'check-grace@example.com')
    const id = '00000000-0000-4000-8000-00000000c201'
    const created = await api('/api/check-ins', {
      method: 'POST',
      cookie: ada,
      body: JSON.stringify({ id, energy: 'low', note: 'ada only' }),
    })
    assert.equal(created.status, 201)

    assert.deepEqual(itemsOf((await api('/api/check-ins', { cookie: grace })).body), [])
    const stolen = await api('/api/check-ins', {
      method: 'POST',
      cookie: grace,
      body: JSON.stringify({ id, energy: 'great', note: 'mine' }),
    })
    assert.equal(stolen.status, 409)
    assert.deepEqual(stolen.body, {
      error: 'conflict',
      message: 'That check-in could not be saved. It is still here.',
    })
    const adaItems = itemsOf((await api('/api/check-ins', { cookie: ada })).body)
    assert.equal(adaItems.find((item) => item.id === id)?.note, 'ada only')
    assert.equal(adaItems.find((item) => item.id === id)?.energy, 'low')
  })

  it('returns the account copy when a phone edit is based on an older version', async () => {
    const ada = await signup('check_changed', 'check-changed@example.com')
    const id = '00000000-0000-4000-8000-00000000c301'
    const created = await api('/api/check-ins', {
      method: 'POST',
      cookie: ada,
      body: JSON.stringify({ id, energy: 'low', note: 'first' }),
    })
    assert.equal(created.status, 201)
    const first = checkIn(created.body)
    const edited = await api('/api/check-ins', {
      method: 'POST',
      cookie: ada,
      body: JSON.stringify({ id, energy: 'okay', note: 'second' }),
    })
    assert.equal(edited.status, 200)
    const second = checkIn(edited.body)

    const stale = await api('/api/check-ins', {
      method: 'POST',
      cookie: ada,
      body: JSON.stringify({ id, energy: 'great', note: 'old phone', baseUpdatedAt: first.updatedAt }),
    })
    assert.equal(stale.status, 409)
    assert.ok(stale.body && typeof stale.body === 'object')
    const body = stale.body as { error?: unknown; message?: unknown; item?: unknown }
    assert.equal(body.error, 'changed')
    assert.equal(typeof body.message, 'string')
    const item = checkIn(body.item)
    assert.equal(item.note, 'second')
    assert.equal(item.updatedAt, second.updatedAt)
    assert.equal(itemsOf((await api('/api/check-ins', { cookie: ada })).body).find((row) => row.id === id)?.note, 'second')

    const missing = await api('/api/check-ins', {
      method: 'POST',
      cookie: ada,
      body: JSON.stringify({ id, energy: 'great', note: 'no version', baseUpdatedAt: null }),
    })
    assert.equal(missing.status, 409)
    assert.ok(missing.body && typeof missing.body === 'object')
    const missingBody = missing.body as { error?: unknown; item?: unknown }
    assert.equal(missingBody.error, 'changed')
    const missingItem = checkIn(missingBody.item)
    assert.equal(missingItem.note, 'second')
    assert.equal(missingItem.updatedAt, second.updatedAt)
    assert.equal(itemsOf((await api('/api/check-ins', { cookie: ada })).body).find((row) => row.id === id)?.note, 'second')

    const invalid = await api('/api/check-ins', {
      method: 'POST',
      cookie: ada,
      body: JSON.stringify({ id, energy: 'great', note: 'bad version', baseUpdatedAt: 'yesterday' }),
    })
    assert.equal(invalid.status, 400)
    assert.deepEqual(invalid.body, { error: 'invalid_body', message: 'That check-in could not be saved.' })

    const sameWords = await api('/api/check-ins', {
      method: 'POST',
      cookie: ada,
      body: JSON.stringify({ id, energy: 'okay', note: 'second', updatedAt: new Date(Date.now() - 60 * 60 * 1000).toISOString() }),
    })
    assert.equal(sameWords.status, 200)
    assert.equal(checkIn(sameWords.body).note, 'second')
    assert.equal(checkIn(sameWords.body).updatedAt, second.updatedAt)

    const hourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString()
    const byUpdatedAt = await api('/api/check-ins', {
      method: 'POST',
      cookie: ada,
      body: JSON.stringify({ id, energy: 'low', note: 'older text', updatedAt: hourAgo }),
    })
    assert.equal(byUpdatedAt.status, 409)
    assert.equal((byUpdatedAt.body as { error?: unknown }).error, 'changed')
    assert.equal(checkIn((byUpdatedAt.body as { item?: unknown }).item).note, 'second')

    const bySentAt = await api('/api/check-ins', {
      method: 'POST',
      cookie: ada,
      body: JSON.stringify({ id, energy: 'low', note: 'sent only', sentAt: hourAgo }),
    })
    assert.equal(bySentAt.status, 409)
    assert.equal((bySentAt.body as { error?: unknown }).error, 'changed')
    assert.equal(checkIn((bySentAt.body as { item?: unknown }).item).note, 'second')

    const badTime = await api('/api/check-ins', {
      method: 'POST',
      cookie: ada,
      body: JSON.stringify({ id, energy: 'low', note: 'bad stamp', updatedAt: 'not a time' }),
    })
    assert.equal(badTime.status, 400)
    assert.deepEqual(badTime.body, { error: 'invalid_body', message: 'That check-in could not be saved.' })
    assert.equal(itemsOf((await api('/api/check-ins', { cookie: ada })).body).find((row) => row.id === id)?.note, 'second')

    const freshId = '00000000-0000-4000-8000-00000000c303'
    const createdFromPhone = await api('/api/check-ins', {
      method: 'POST',
      cookie: ada,
      body: JSON.stringify({ id: freshId, energy: 'great', note: 'new phone', updatedAt: hourAgo }),
    })
    assert.equal(createdFromPhone.status, 201)
    assert.equal(checkIn(createdFromPhone.body).note, 'new phone')
  })

  it('does not reveal a check-in when a phone copy uses someone else’s id', async () => {
    const ada = await signup('check_phone_owner', 'check-phone-owner@example.com')
    const grace = await signup('check_phone_other', 'check-phone-other@example.com')
    const id = '00000000-0000-4000-8000-00000000c302'
    const created = await api('/api/check-ins', {
      method: 'POST',
      cookie: ada,
      body: JSON.stringify({ id, energy: 'low', note: 'ada only' }),
    })
    assert.equal(created.status, 201)
    const stolen = await api('/api/check-ins', {
      method: 'POST',
      cookie: grace,
      body: JSON.stringify({
        id,
        energy: 'great',
        note: 'mine',
        baseUpdatedAt: checkIn(created.body).updatedAt,
      }),
    })
    assert.equal(stolen.status, 409)
    assert.deepEqual(stolen.body, {
      error: 'conflict',
      message: 'That check-in could not be saved. It is still here.',
    })
    assert.equal(itemsOf((await api('/api/check-ins', { cookie: ada })).body).find((row) => row.id === id)?.note, 'ada only')
  })

  it('rejects a missing energy, a mood off the list, a long note, and the wrong method', async () => {
    const ada = await signup('check_valid', 'check-valid@example.com')
    const missing = await api('/api/check-ins', {
      method: 'POST',
      cookie: ada,
      body: JSON.stringify({ mood: 'calm' }),
    })
    assert.equal(missing.status, 400)
    assert.deepEqual(missing.body, { error: 'invalid_body', message: ENERGY_REQUIRED })

    const badMood = await api('/api/check-ins', {
      method: 'POST',
      cookie: ada,
      body: JSON.stringify({ energy: 'okay', mood: 'happy' }),
    })
    assert.equal(badMood.status, 400)
    assert.deepEqual(badMood.body, { error: 'invalid_body', message: MOOD_INVALID })

    const tooLong = await api('/api/check-ins', {
      method: 'POST',
      cookie: ada,
      body: JSON.stringify({ energy: 'okay', note: 'a'.repeat(MAX_NOTE_LENGTH + 1) }),
    })
    assert.equal(tooLong.status, 400)
    assert.deepEqual(tooLong.body, { error: 'invalid_body', message: NOTE_TOO_LONG })

    const blank = await api('/api/check-ins', {
      method: 'POST',
      cookie: ada,
      body: JSON.stringify({ energy: 'great', note: '   ', mood: null }),
    })
    assert.equal(blank.status, 201)
    assert.equal(checkIn(blank.body).note, null)
    assert.equal(checkIn(blank.body).mood, null)

    const emoji = await api('/api/check-ins', {
      method: 'POST',
      cookie: ada,
      body: JSON.stringify({ energy: 'low', note: '🙂'.repeat(MAX_NOTE_LENGTH) }),
    })
    assert.equal(emoji.status, 201)

    const malformed = await api('/api/check-ins', { method: 'POST', cookie: ada, body: '{' })
    assert.equal(malformed.status, 400)
    assert.equal((await api('/api/check-ins', { method: 'PUT', cookie: ada, body: '{}' })).status, 405)
    assert.equal((await api('/api/check-ins/extra', { cookie: ada })).status, 404)
  })

  it('keeps two students apart when they check in at the same time', async () => {
    const ada = await signup('check_race_a', 'check-race-a@example.com')
    const grace = await signup('check_race_b', 'check-race-b@example.com')
    const [left, right] = await Promise.all([
      api('/api/check-ins', { method: 'POST', cookie: ada, body: JSON.stringify({ energy: 'low', note: 'ada at once' }) }),
      api('/api/check-ins', {
        method: 'POST',
        cookie: grace,
        body: JSON.stringify({ energy: 'great', note: 'grace at once' }),
      }),
    ])
    assert.equal(left.status, 201)
    assert.equal(right.status, 201)
    const adaNotes = itemsOf((await api('/api/check-ins', { cookie: ada })).body).map((item) => item.note)
    const graceNotes = itemsOf((await api('/api/check-ins', { cookie: grace })).body).map((item) => item.note)
    assert.equal(adaNotes.includes('ada at once'), true)
    assert.equal(adaNotes.includes('grace at once'), false)
    assert.equal(graceNotes.includes('grace at once'), true)
    assert.equal(graceNotes.includes('ada at once'), false)
  })
})
