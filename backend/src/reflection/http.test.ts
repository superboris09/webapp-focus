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
import { TASKS_INVALID, TEXT_TOO_LONG, WEEK_INVALID, ZONE_INVALID } from './domain.js'
import { currentWeekStart } from './week.js'

type ApiResult = { status: number; body: unknown; cookies: string[] }

const FULL_SENTENCE =
  'You finished 4 focus sessions. Focus time was 1 hr 35 min. Wednesday had the most focus time. Brain dump: 4 thoughts, 1 task created, 1 task completed, and 1 thought saved as a note. 1 open task can carry into next week. Energy was highest in the morning. 2 notes were added.'

const directory = mkdtempSync(join(tmpdir(), 'webapp-reflection-'))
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

async function signup(username: string, email: string): Promise<{ cookie: string; id: string }> {
  const created = await api('/api/signup', {
    method: 'POST',
    body: JSON.stringify({ username, email, password: 'correct horse' }),
  })
  assert.equal(created.status, 201)
  assert.ok(created.body && typeof created.body === 'object')
  const id = (created.body as { id?: unknown }).id
  assert.equal(typeof id, 'string')
  return { cookie: cookiePair(created.cookies), id: id as string }
}

function record(body: unknown): Record<string, unknown> {
  assert.ok(body && typeof body === 'object' && !Array.isArray(body))
  return body as Record<string, unknown>
}

describe('weekly reflection http', { concurrency: false }, () => {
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
    const missing = await api('/api/weekly-reflection?weekStart=2026-11-16&timeZone=UTC')
    assert.equal(missing.status, 401)
    assert.deepEqual(missing.body, { error: 'unauthenticated', message: 'Sign in to continue.' })
    const posted = await api('/api/weekly-reflection', {
      method: 'PUT',
      body: JSON.stringify({ weekStart: '2026-11-16', timeZone: 'UTC' }),
    })
    assert.equal(posted.status, 401)
  })

  it('aggregates one student only, including the Los Angeles Sunday that is Monday in UTC', async () => {
    const ada = await signup('reflect_ada', 'reflect-ada@example.com')
    const grace = await signup('reflect_grace', 'reflect-grace@example.com')
    seedWeek(ada.id)
    seedOwnedOnly(grace.id)

    const listed = await api('/api/weekly-reflection?weekStart=2026-11-16&timeZone=UTC', { cookie: ada.cookie })
    assert.equal(listed.status, 200)
    const body = record(listed.body)
    assert.equal(body.sentence, FULL_SENTENCE)
    assert.equal(body.weekStart, '2026-11-16')
    assert.equal(body.weekEnd, '2026-11-22')
    assert.equal(body.reflection, null)
    const focus = record(body.focus)
    assert.equal(focus.sessionsCompleted, 4)
    assert.equal(focus.totalSeconds, 5700)

    const graceWeek = record(
      (await api('/api/weekly-reflection?weekStart=2026-11-16&timeZone=UTC', { cookie: grace.cookie })).body,
    )
    assert.equal(record(graceWeek.focus).sessionsCompleted, 1)
    assert.equal(record(graceWeek.focus).totalSeconds, 60)
    assert.equal(record(graceWeek.brainDump).thoughtsCaptured, 0)
    assert.equal(record(graceWeek.checkIn).total, 0)
    const graceNotes = record(graceWeek.notes)
    assert.equal(graceNotes.available, true)
    assert.equal(graceNotes.count, 0)

    const losAngeles = record(
      (
        await api('/api/weekly-reflection?weekStart=2026-11-09&timeZone=America%2FLos_Angeles', {
          cookie: ada.cookie,
        })
      ).body,
    )
    assert.equal(record(losAngeles.focus).sessionsCompleted, 2)
    assert.equal(record(losAngeles.focus).totalSeconds, 1200)
    assert.equal(record(record(losAngeles.focus).bestDay).label, 'Sunday')
    const nextLosAngeles = record(
      (
        await api('/api/weekly-reflection?weekStart=2026-11-16&timeZone=America%2FLos_Angeles', {
          cookie: ada.cookie,
        })
      ).body,
    )
    const days = nextLosAngeles.focus
    assert.equal(record(days).sessionsCompleted, 4)
    assert.equal(record(days).totalSeconds, 5700)
    assert.equal(record(record(days).bestDay).label, 'Wednesday')
  })

  it('creates one reflection per week and updates that same row', async () => {
    const ada = await signup('reflect_save', 'reflect-save@example.com')
    const task = '00000000-0000-4000-8000-00000000aa01'
    const created = await api('/api/weekly-reflection', {
      method: 'PUT',
      cookie: ada.cookie,
      body: JSON.stringify({
        weekStart: '2026-11-16',
        timeZone: 'UTC',
        wentWell: '  I started  ',
        wasHard: '',
        tryNext: null,
        focusTaskIds: [task.toUpperCase()],
      }),
    })
    assert.equal(created.status, 201)
    const first = record(created.body)
    assert.equal(first.wentWell, 'I started')
    assert.equal(first.wasHard, null)
    assert.equal(first.tryNext, null)
    assert.deepEqual(first.focusTaskIds, [task])
    assert.equal(first.kept, false)
    assert.equal(typeof first.createdAt, 'string')
    assert.equal(first.updatedAt, first.createdAt)

    const updated = await api('/api/weekly-reflection', {
      method: 'PUT',
      cookie: ada.cookie,
      body: JSON.stringify({
        weekStart: '2026-11-16',
        timeZone: 'America/New_York',
        wasHard: 'Getting started',
        focusTaskIds: [],
      }),
    })
    assert.equal(updated.status, 200)
    const second = record(updated.body)
    assert.equal(second.wentWell, null)
    assert.equal(second.wasHard, 'Getting started')
    assert.equal(second.createdAt, first.createdAt)
    assert.notEqual(second.updatedAt, first.updatedAt)
    assert.deepEqual(second.focusTaskIds, [])

    const rows = db.all('SELECT week_start FROM weekly_reflections WHERE student_id = ?', [ada.id])
    assert.equal(rows.length, 1)

    const loaded = record(
      (await api('/api/weekly-reflection?weekStart=2026-11-16&timeZone=UTC', { cookie: ada.cookie })).body,
    )
    const reflection = record(loaded.reflection)
    assert.equal(reflection.wasHard, 'Getting started')
    assert.equal(reflection.createdAt, first.createdAt)

    const other = await signup('reflect_other', 'reflect-other@example.com')
    const hidden = record(
      (await api('/api/weekly-reflection?weekStart=2026-11-16&timeZone=UTC', { cookie: other.cookie })).body,
    )
    assert.equal(hidden.reflection, null)
  })

  it('keeps the newer copy when an older import arrives, then accepts a newer one', async () => {
    const ada = await signup('reflect_newer', 'reflect-newer@example.com')
    const saved = await api('/api/weekly-reflection', {
      method: 'PUT',
      cookie: ada.cookie,
      body: JSON.stringify({ weekStart: '2026-11-09', timeZone: 'UTC', wentWell: 'Server copy' }),
    })
    assert.equal(saved.status, 201)

    const older = await api('/api/weekly-reflection', {
      method: 'PUT',
      cookie: ada.cookie,
      body: JSON.stringify({
        weekStart: '2026-11-09',
        timeZone: 'UTC',
        wentWell: 'Old device copy',
        keepNewer: true,
        updatedAt: '2020-01-06T00:00:00.000Z',
      }),
    })
    assert.equal(older.status, 200)
    assert.equal(record(older.body).kept, true)
    assert.equal(record(older.body).wentWell, 'Server copy')

    const newer = await api('/api/weekly-reflection', {
      method: 'PUT',
      cookie: ada.cookie,
      body: JSON.stringify({
        weekStart: '2026-11-09',
        timeZone: 'UTC',
        wentWell: 'Newer device copy',
        keepNewer: true,
        updatedAt: '2090-01-07T00:00:00.000Z',
      }),
    })
    assert.equal(newer.status, 200)
    assert.equal(record(newer.body).kept, false)
    assert.equal(record(newer.body).wentWell, 'Newer device copy')
    const stored = db.get('SELECT went_well FROM weekly_reflections WHERE student_id = ? AND week_start = ?', [
      ada.id,
      '2026-11-09',
    ])
    assert.equal(stored?.went_well, 'Newer device copy')
  })

  it('rejects a bad week, a bad zone, a long note, too many tasks, and the wrong method', async () => {
    const ada = await signup('reflect_valid', 'reflect-valid@example.com')
    const tuesday = await api('/api/weekly-reflection', {
      method: 'PUT',
      cookie: ada.cookie,
      body: JSON.stringify({ weekStart: '2026-11-17', timeZone: 'UTC', wentWell: 'Nope' }),
    })
    assert.equal(tuesday.status, 400)
    assert.deepEqual(tuesday.body, { error: 'invalid_body', message: WEEK_INVALID })

    const zone = await api('/api/weekly-reflection?weekStart=2026-11-16&timeZone=Not%2FAZone', { cookie: ada.cookie })
    assert.equal(zone.status, 400)
    assert.deepEqual(zone.body, { error: 'invalid_body', message: ZONE_INVALID })

    const long = await api('/api/weekly-reflection', {
      method: 'PUT',
      cookie: ada.cookie,
      body: JSON.stringify({ weekStart: '2026-11-16', timeZone: 'UTC', tryNext: 'n'.repeat(2001) }),
    })
    assert.equal(long.status, 400)
    assert.deepEqual(long.body, { error: 'invalid_body', message: TEXT_TOO_LONG })

    const tasks = await api('/api/weekly-reflection', {
      method: 'PUT',
      cookie: ada.cookie,
      body: JSON.stringify({
        weekStart: '2026-11-16',
        timeZone: 'UTC',
        focusTaskIds: [
          '00000000-0000-4000-8000-000000000001',
          '00000000-0000-4000-8000-000000000002',
          '00000000-0000-4000-8000-000000000003',
        ],
      }),
    })
    assert.equal(tasks.status, 400)
    assert.deepEqual(tasks.body, { error: 'invalid_body', message: TASKS_INVALID })

    const method = await api('/api/weekly-reflection?weekStart=2026-11-16&timeZone=UTC', {
      method: 'POST',
      cookie: ada.cookie,
      body: JSON.stringify({ weekStart: '2026-11-16', timeZone: 'UTC' }),
    })
    assert.equal(method.status, 405)
    const empty = await api('/api/weekly-reflection', { method: 'PUT', cookie: ada.cookie, body: '' })
    assert.equal(empty.status, 400)
    const doubled = await api(
      '/api/weekly-reflection?weekStart=2026-11-16&weekStart=2026-11-09&timeZone=UTC',
      { cookie: ada.cookie },
    )
    assert.equal(doubled.status, 400)

    const rows = db.all('SELECT week_start FROM weekly_reflections WHERE student_id = ?', [ada.id])
    assert.equal(rows.length, 0)
  })

  it('defaults a missing week to the current Monday', async () => {
    const ada = await signup('reflect_current', 'reflect-current@example.com')
    const loaded = await api('/api/weekly-reflection?timeZone=UTC', { cookie: ada.cookie })
    assert.equal(loaded.status, 200)
    assert.equal(record(loaded.body).weekStart, currentWeekStart(Date.now(), 'UTC'))
  })
})

function seedWeek(studentId: string): void {
  const sessions: Array<[string, string, string, number, string | null, number | null]> = [
    ['mon', 'work', 'stopped', 1500, '2026-11-16T10:25:00.000Z', 1500],
    ['wed', 'work', 'stopped', 3000, '2026-11-18T10:50:00.000Z', 3000],
    ['pause', 'pause', 'stopped', 300, '2026-11-18T12:05:00.000Z', 300],
    ['running', 'work', 'running', 1500, null, null],
    ['sun', 'work', 'stopped', 600, '2026-11-22T23:10:00.000Z', 600],
    ['before', 'work', 'stopped', 600, '2026-11-15T23:10:00.000Z', 600],
    ['after', 'work', 'stopped', 600, '2026-11-23T00:10:00.000Z', 600],
    ['la-sunday', 'work', 'stopped', 600, '2026-11-16T07:40:00.000Z', 600],
  ]
  const started: Record<string, string> = {
    mon: '2026-11-16T10:00:00.000Z',
    wed: '2026-11-18T10:00:00.000Z',
    pause: '2026-11-18T12:00:00.000Z',
    running: '2026-11-17T10:00:00.000Z',
    sun: '2026-11-22T23:00:00.000Z',
    before: '2026-11-15T23:00:00.000Z',
    after: '2026-11-23T00:00:00.000Z',
    'la-sunday': '2026-11-16T07:30:00.000Z',
  }
  for (const [id, mode, status, duration, stoppedAt, elapsed] of sessions) {
    db.run(
      `INSERT INTO focus_sessions (
         id, mode, duration_seconds, started_at, status, stopped_at, elapsed_seconds, student_id, capability_hash
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [`ada-${id}`, mode, duration, started[id], status, stoppedAt, elapsed, studentId, null],
    )
  }
  db.run(
    `INSERT INTO focus_sessions (
       id, mode, duration_seconds, started_at, status, stopped_at, elapsed_seconds, student_id, capability_hash
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ['anon-week', 'work', 60, '2026-11-16T12:00:00.000Z', 'stopped', '2026-11-16T12:01:00.000Z', 60, null, null],
  )

  const thoughts: Array<[string, string, string, number, string, string]> = [
    ['b1', 'Buy milk', 'inbox', 0, '2026-11-16T09:00:00.000Z', '2026-11-16T09:00:00.000Z'],
    ['b2', 'Read chapter 1', 'task', 1, '2026-11-17T09:00:00.000Z', '2026-11-17T18:00:00.000Z'],
    ['b3', 'Lecture idea', 'note', 0, '2026-11-18T09:00:00.000Z', '2026-11-18T11:00:00.000Z'],
    ['b4', 'noise', 'discarded', 0, '2026-11-19T09:00:00.000Z', '2026-11-19T09:00:00.000Z'],
    ['b5', 'Carry the lab report', 'task', 0, '2026-11-10T09:00:00.000Z', '2026-11-10T09:00:00.000Z'],
    ['b6', 'Next week task', 'task', 0, '2026-11-23T09:00:00.000Z', '2026-11-23T09:00:00.000Z'],
  ]
  for (const [id, body, bucket, done, createdAt, updatedAt] of thoughts) {
    db.run(
      `INSERT INTO brain_dump_items (
         id, student_id, body, bucket, done, note_document_id, discarded_from, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [`ada-${id}`, studentId, body, bucket, done, null, bucket === 'discarded' ? 'inbox' : null, createdAt, updatedAt],
    )
  }

  const checkIns: Array<[string, string, string | null, string | null, string]> = [
    ['c1', 'great', 'calm', 'ready', '2026-11-16T08:00:00.000Z'],
    ['c2', 'okay', null, null, '2026-11-16T09:30:00.000Z'],
    ['c3', 'low', 'tired', null, '2026-11-18T09:00:00.000Z'],
    ['c4', 'great', 'steady', null, '2026-11-18T09:30:00.000Z'],
  ]
  for (const [id, energy, mood, note, createdAt] of checkIns) {
    db.run(
      `INSERT INTO check_ins (id, student_id, energy, mood, note, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
      [`ada-${id}`, studentId, energy, mood, note, createdAt],
    )
  }

  insertNote(`ada-n1`, studentId, 'Cells.md', '2026-11-16T12:00:00.000Z', null)
  insertNote(`ada-n2`, studentId, 'Essay plan.md', '2026-11-20T12:00:00.000Z', null)
  insertNote(`ada-n3`, studentId, 'Old.md', '2026-11-10T12:00:00.000Z', null)
  insertNote(`ada-n4`, studentId, 'Deleted.md', '2026-11-18T12:00:00.000Z', '2026-11-19T12:00:00.000Z')
}

function seedOwnedOnly(studentId: string): void {
  db.run(
    `INSERT INTO focus_sessions (
       id, mode, duration_seconds, started_at, status, stopped_at, elapsed_seconds, student_id, capability_hash
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      'grace-one',
      'work',
      60,
      '2026-11-16T15:00:00.000Z',
      'stopped',
      '2026-11-16T15:01:00.000Z',
      60,
      studentId,
      null,
    ],
  )
}

function insertNote(id: string, studentId: string, name: string, createdAt: string, deletedAt: string | null): void {
  db.run(
    `INSERT INTO notes (
       id, student_id, topic_id, original_name, stored_name, ext, mime, size_bytes,
       checksum_sha256, status, page_count, thumb_available, preview_pdf_available,
       preview_source, created_at, updated_at, deleted_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      studentId,
      null,
      name,
      'original.md',
      'md',
      'text/markdown',
      12,
      'ab',
      'ready',
      null,
      0,
      0,
      'text',
      createdAt,
      createdAt,
      deletedAt,
    ],
  )
}
