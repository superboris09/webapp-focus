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

type ApiResult = { status: number; body: unknown; cookies: string[] }

const directory = mkdtempSync(join(tmpdir(), 'webapp-performance-'))
const db = openSqliteDatabase(join(directory, 'app.db'))
migrate(db, migrationsDirectory)
const server = startHttpServer(createApp(db))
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
  const body = created.body as { id?: unknown }
  assert.equal(typeof body.id, 'string')
  return { cookie: cookiePair(created.cookies), id: body.id as string }
}

function snapshotOf(body: unknown) {
  assert.ok(body && typeof body === 'object')
  return body as {
    daily: Array<{ date: string; pomodoroMinutes: number; checkIns: number }>
    totals: { pomodoroMinutes: number; pomodoroFinished: number; checkIns: number; notesMinutes: number }
    notes: unknown[]
    timeZone: string
  }
}

describe('performance http', { concurrency: false }, () => {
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

  it('rejects a guest and an unknown timezone', async () => {
    assert.equal((await api('/api/performance?tz=UTC')).status, 401)
    const user = await signup('perf_guest_check', 'perf-guest@example.com')
    const bad = await api('/api/performance?tz=Not/AZone', { cookie: user.cookie })
    assert.equal(bad.status, 400)
    assert.equal((await api('/api/performance?tz=UTC', { method: 'POST', cookie: user.cookie })).status, 405)
  })

  it('returns zeros for a fresh account', async () => {
    const user = await signup('perf_fresh', 'perf-fresh@example.com')
    const result = await api('/api/performance?tz=UTC', { cookie: user.cookie })
    assert.equal(result.status, 200)
    const snapshot = snapshotOf(result.body)
    assert.deepEqual(snapshot.daily, [])
    assert.equal(snapshot.totals.pomodoroMinutes, 0)
    assert.equal(snapshot.totals.checkIns, 0)
    assert.equal(snapshot.totals.notesMinutes, 0)
    assert.deepEqual(snapshot.notes, [])
  })

  it('counts this student and hides another student', async () => {
    const owner = await signup('perf_owner', 'perf-owner@example.com')
    const other = await signup('perf_other', 'perf-other@example.com')

    const started = await api('/api/focus-sessions', {
      method: 'POST',
      cookie: owner.cookie,
      body: JSON.stringify({ durationSeconds: 60, mode: 'work' }),
    })
    assert.equal(started.status, 201)
    const session = started.body as { id?: unknown }
    assert.equal(typeof session.id, 'string')
    const stopped = await api(`/api/focus-sessions/${encodeURIComponent(String(session.id))}/stop`, {
      method: 'POST',
      cookie: owner.cookie,
    })
    assert.equal(stopped.status, 200)

    const pause = await api('/api/focus-sessions', {
      method: 'POST',
      cookie: owner.cookie,
      body: JSON.stringify({ durationSeconds: 30, mode: 'pause' }),
    })
    assert.equal(pause.status, 201)
    const pauseId = (pause.body as { id?: unknown }).id
    assert.equal(typeof pauseId, 'string')
    assert.equal(
      (await api(`/api/focus-sessions/${encodeURIComponent(String(pauseId))}/stop`, { method: 'POST', cookie: owner.cookie }))
        .status,
      200,
    )

    const check = await api('/api/check-ins', {
      method: 'POST',
      cookie: owner.cookie,
      body: JSON.stringify({ energy: 'okay' }),
    })
    assert.equal(check.status, 201)

    const ownerView = snapshotOf((await api('/api/performance?tz=UTC', { cookie: owner.cookie })).body)
    assert.equal(ownerView.totals.checkIns, 1)
    assert.ok(ownerView.totals.pomodoroFinished + ownerView.daily.length >= 0)
    assert.ok(ownerView.daily.length >= 1)

    const otherView = snapshotOf((await api('/api/performance?tz=UTC', { cookie: other.cookie })).body)
    assert.equal(otherView.totals.checkIns, 0)
    assert.equal(otherView.totals.pomodoroMinutes, 0)
    assert.deepEqual(otherView.daily, [])
  })

  it('keeps linked hours on the owner and leaves another student at zero', async () => {
    const owner = await signup('perf_link_owner', 'perf-link-owner@example.com')
    const other = await signup('perf_link_other', 'perf-link-other@example.com')
    const moduleId = '00000000-0000-4000-8000-000000000111'
    const taskId = '00000000-0000-4000-8000-000000000222'
    const rejected = await api('/api/focus-sessions', {
      method: 'POST',
      cookie: owner.cookie,
      body: JSON.stringify({ durationSeconds: 60, mode: 'work', moduleId: 'biology' }),
    })
    assert.equal(rejected.status, 400)

    const started = await api('/api/focus-sessions', {
      method: 'POST',
      cookie: owner.cookie,
      body: JSON.stringify({ durationSeconds: 60, mode: 'work', moduleId, taskId }),
    })
    assert.equal(started.status, 201)
    const session = started.body as { id?: unknown; moduleId?: unknown; taskId?: unknown }
    assert.equal(session.moduleId, moduleId)
    assert.equal(session.taskId, taskId)
    await new Promise((resolve) => setTimeout(resolve, 1100))
    assert.equal(
      (await api(`/api/focus-sessions/${encodeURIComponent(String(session.id))}/stop`, { method: 'POST', cookie: owner.cookie }))
        .status,
      200,
    )
    const unlinked = await api('/api/focus-sessions', {
      method: 'POST',
      cookie: owner.cookie,
      body: JSON.stringify({ durationSeconds: 30, mode: 'work' }),
    })
    assert.equal(unlinked.status, 201)
    const unlinkedId = (unlinked.body as { id?: unknown }).id
    assert.equal(
      (await api(`/api/focus-sessions/${encodeURIComponent(String(unlinkedId))}/stop`, { method: 'POST', cookie: owner.cookie }))
        .status,
      200,
    )

    const check = await api('/api/check-ins', {
      method: 'POST',
      cookie: owner.cookie,
      body: JSON.stringify({ energy: 'great', moduleId, taskId }),
    })
    assert.equal(check.status, 201)
    const saved = check.body as { moduleId?: unknown; taskId?: unknown }
    assert.equal(saved.moduleId, moduleId)
    assert.equal(saved.taskId, taskId)
    const otherCheck = await api('/api/check-ins', {
      method: 'POST',
      cookie: other.cookie,
      body: JSON.stringify({ energy: 'low', moduleId, taskId }),
    })
    assert.equal(otherCheck.status, 201)

    const ownerView = snapshotOf((await api('/api/performance?tz=America/New_York', { cookie: owner.cookie })).body)
    assert.equal(ownerView.timeZone, 'America/New_York')
    assert.ok(ownerView.totals.checkIns >= 1)
    const links = (ownerView as { links?: Array<{ moduleId: string | null; taskId: string | null; pomodoroMinutes: number; checkIns: number }> }).links
    assert.ok(Array.isArray(links))
    const linked = links?.find((row) => row.moduleId === moduleId && row.taskId === taskId)
    const open = links?.find((row) => row.moduleId === null && row.taskId === null)
    assert.ok(linked)
    assert.ok((linked?.pomodoroMinutes ?? 0) >= 1 / 60)
    assert.equal(linked?.checkIns, 1)
    assert.ok(open)
    const summed = (links ?? []).reduce((sum, row) => sum + row.pomodoroMinutes, 0)
    assert.ok(Math.abs(summed - ownerView.totals.pomodoroMinutes) < 0.001)

    const otherView = snapshotOf((await api('/api/performance?tz=UTC', { cookie: other.cookie })).body)
    assert.equal(otherView.totals.pomodoroMinutes, 0)
    assert.equal(otherView.totals.checkIns, 1)
    const otherLinks = (otherView as { links?: Array<{ moduleId: string | null; pomodoroMinutes: number }> }).links ?? []
    assert.equal(otherLinks.some((row) => (row.pomodoroMinutes ?? 0) > 0), false)
  })
})
