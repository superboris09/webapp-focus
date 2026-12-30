import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, describe, it } from 'node:test'

import { createApp } from '../app.js'
import { FLASHCARDS_ROOT } from '../flashcards/index.js'
import { startHttpServer } from '../http/server.js'
import { migrate } from '../storage/migrate.js'
import { migrationsDirectory } from '../storage/paths.js'
import { openSqliteDatabase } from '../storage/sqlite.js'

type ApiResult = { status: number; body: unknown; cookies: string[] }

const directory = mkdtempSync(join(tmpdir(), 'webapp-learning-sync-'))
const db = openSqliteDatabase(join(directory, 'app.db'))
migrate(db, migrationsDirectory)
const server = startHttpServer(createApp(db))
let base = ''

async function api(path: string, init: RequestInit & { cookie?: string } = {}): Promise<ApiResult> {
  const { cookie, ...rest } = init
  const headers = new Headers(rest.headers)
  if (cookie) headers.set('cookie', cookie)
  if (rest.body !== undefined && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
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

const subject = {
  name: 'Biology',
  examDate: '2027-06-01',
  creditPoints: 5,
  examAttempt: 1,
  difficulty: 'medium',
}

function emptyActivity(revision: number) {
  return {
    version: 3,
    revision,
    updatedAt: '2026-12-30T12:00:00.000Z',
    blocks: [],
    archivedBlocks: [],
    acceptedPlans: [],
    sessions: [],
    sessionReceipts: [],
    sessionHistory: [],
    weeklyGoalSnapshots: [],
  }
}

describe('account learning sync', { concurrency: false }, () => {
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
    rmSync(FLASHCARDS_ROOT, { recursive: true, force: true })
  })

  it('requires a session and keeps each account isolated', async () => {
    assert.equal((await api('/api/study-modules')).status, 401)
    assert.equal((await api('/api/planning-settings')).status, 401)
    assert.equal((await api('/api/learning-activity')).status, 401)
    assert.equal((await api('/api/study-organizer')).status, 401)
    assert.equal((await api('/api/flashcards/workspace')).status, 401)

    const ada = await signup('learn_ada', 'learn-ada@example.com')
    const grace = await signup('learn_grace', 'learn-grace@example.com')

    const created = await api('/api/study-modules', {
      method: 'POST',
      cookie: ada,
      body: JSON.stringify(subject),
    })
    assert.equal(created.status, 201)
    const id = (created.body as { id?: string }).id
    assert.equal(typeof id, 'string')

    const listed = await api('/api/study-modules', { cookie: ada })
    assert.equal(listed.status, 200)
    assert.equal((listed.body as { modules: unknown[] }).modules.length, 1)

    const otherList = await api('/api/study-modules', { cookie: grace })
    assert.equal((otherList.body as { modules: unknown[] }).modules.length, 0)
    assert.equal((await api(`/api/study-modules/${id}`, { cookie: grace })).status, 404)
    assert.equal(
      (
        await api(`/api/study-modules/${id}`, {
          method: 'PUT',
          cookie: grace,
          body: JSON.stringify({ ...subject, name: 'Stolen' }),
        })
      ).status,
      404,
    )
  })

  it('rejects a stale planning save and a stale week save', async () => {
    const ada = await signup('learn_plan', 'learn-plan@example.com')
    const settings = {
      profile: null,
      commitments: [],
      commitmentExceptions: [],
      absences: [],
      dayOverrides: [],
      moduleDemands: [],
    }
    const saved = await api('/api/planning-settings', {
      method: 'PUT',
      cookie: ada,
      body: JSON.stringify({ expectedRevision: 0, settings }),
    })
    assert.equal(saved.status, 200)
    assert.equal((saved.body as { revision: number }).revision, 1)

    const stale = await api('/api/planning-settings', {
      method: 'PUT',
      cookie: ada,
      body: JSON.stringify({ expectedRevision: 0, settings }),
    })
    assert.equal(stale.status, 409)

    const week = await api('/api/learning-activity', {
      method: 'PUT',
      cookie: ada,
      body: JSON.stringify({ expectedRevision: 0, document: emptyActivity(1) }),
    })
    assert.equal(week.status, 200)
    const staleWeek = await api('/api/learning-activity', {
      method: 'PUT',
      cookie: ada,
      body: JSON.stringify({ expectedRevision: 0, document: emptyActivity(1) }),
    })
    assert.equal(staleWeek.status, 409)

    const guarded = await api('/api/learning-activity', {
      method: 'PUT',
      cookie: ada,
      body: JSON.stringify({
        expectedRevision: 1,
        expectedPlanningRevision: 0,
        document: emptyActivity(2),
      }),
    })
    assert.equal(guarded.status, 409)
  })

  it('stores the organizer and flashcard workspace on the account', async () => {
    const ada = await signup('learn_cards', 'learn-cards@example.com')
    const grace = await signup('learn_cards_b', 'learn-cards-b@example.com')
    const organizer = {
      version: 2,
      revision: 1,
      profile: {
        university: '',
        program: '',
        regulations: '',
        regulationsConfirmed: false,
        currentSemester: 1,
        graduationSemester: 6,
        averageGrade: null,
        totalCredits: null,
      },
      modules: [],
    }
    const saved = await api('/api/study-organizer', {
      method: 'PUT',
      cookie: ada,
      body: JSON.stringify({ expectedRevision: 0, document: organizer }),
    })
    assert.equal(saved.status, 200)
    const loaded = await api('/api/study-organizer', { cookie: ada })
    assert.equal((loaded.body as { revision: number }).revision, 1)
    assert.equal((await api('/api/study-organizer', { cookie: grace }).then((result) => (result.body as { revision: number }).revision)), 0)

    const workspace = {
      format: 'focus-flashcards-workspace',
      version: 1,
      exportedAt: '2026-12-30T12:00:00.000Z',
      stores: {
        archives: [],
        imports: [],
        moduleLinks: [],
        learning: [],
        learningCounters: [],
        assets: [],
        safetySnapshots: [],
        workspaces: [],
      },
      digest: 'abc',
    }
    const put = await fetch(`${base}/api/flashcards/workspace?expectedRevision=0`, {
      method: 'PUT',
      headers: { cookie: ada, 'Content-Type': 'application/json' },
      body: JSON.stringify(workspace),
    })
    assert.equal(put.status, 200)
    const meta = await api('/api/flashcards/workspace?meta=1', { cookie: ada })
    assert.equal((meta.body as { revision: number; workspace: unknown }).revision, 1)
    assert.equal((meta.body as { workspace: unknown }).workspace, null)
    const remote = await api('/api/flashcards/workspace', { cookie: ada })
    assert.equal((remote.body as { revision: number }).revision, 1)
    assert.equal((remote.body as { workspace: { format: string } }).workspace.format, 'focus-flashcards-workspace')
    const other = await api('/api/flashcards/workspace', { cookie: grace })
    assert.equal((other.body as { revision: number }).revision, 0)
    const me = await api('/api/me', { cookie: ada })
    const studentId = (me.body as { id: string }).id
    assert.equal(existsSync(join(FLASHCARDS_ROOT, studentId, 'workspace.json')), true)
  })

  it('lets a guest account keep its own subjects', async () => {
    const guest = await api('/api/auth/guest', { method: 'POST', body: '{}' })
    assert.equal(guest.status, 201)
    const cookie = cookiePair(guest.cookies)
    const created = await api('/api/study-modules', {
      method: 'POST',
      cookie,
      body: JSON.stringify(subject),
    })
    assert.equal(created.status, 201)
    const listed = await api('/api/study-modules', { cookie })
    assert.equal((listed.body as { modules: Array<{ name: string }> }).modules[0]?.name, 'Biology')
  })
})
