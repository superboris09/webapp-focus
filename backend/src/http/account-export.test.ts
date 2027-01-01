import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, describe, it } from 'node:test'

import { createApp } from '../app.js'
import { migrate } from '../storage/migrate.js'
import { migrationsDirectory } from '../storage/paths.js'
import { openSqliteDatabase } from '../storage/sqlite.js'
import { startHttpServer } from './server.js'

type ApiResult = {
  status: number
  body: unknown
  cookies: string[]
  headers: Headers
  text: string
}

const directory = mkdtempSync(join(tmpdir(), 'webapp-account-export-'))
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
    headers: response.headers,
    text,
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

describe('account export', { concurrency: false }, () => {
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

  it('requires a session and returns only the signed-in account', async () => {
    assert.equal((await api('/api/account/export')).status, 401)
    assert.equal((await api('/api/account/export', { method: 'POST' })).status, 405)

    const ada = await signup('export_ada', 'export-ada@example.com')
    const grace = await signup('export_grace', 'export-grace@example.com')

    const created = await api('/api/study-modules', {
      method: 'POST',
      cookie: ada,
      body: JSON.stringify({
        name: 'Biology',
        examDate: '2027-06-01',
        creditPoints: 5,
        examAttempt: 1,
        difficulty: 'medium',
      }),
    })
    assert.equal(created.status, 201)

    const checkIn = await api('/api/check-ins', {
      method: 'POST',
      cookie: ada,
      body: JSON.stringify({ energy: 'low', note: 'ada only' }),
    })
    assert.equal(checkIn.status, 201)

    const exported = await api('/api/account/export', { cookie: ada })
    assert.equal(exported.status, 200)
    assert.match(exported.headers.get('content-disposition') ?? '', /focus-account-data\.json/)
    assert.equal(exported.headers.get('cache-control'), 'private, no-store')
    const body = exported.body as {
      account?: { username?: string; email?: string; isGuest?: boolean }
      subjects?: { modules?: Array<{ name?: string }> }
      checkIns?: Array<{ note?: string | null }>
      password?: unknown
    }
    assert.equal(body.account?.username, 'export_ada')
    assert.equal(body.account?.email, 'export-ada@example.com')
    assert.equal(body.account?.isGuest, false)
    assert.equal(body.subjects?.modules?.[0]?.name, 'Biology')
    assert.equal(body.checkIns?.[0]?.note, 'ada only')
    assert.equal(body.password, undefined)
    assert.equal(exported.text.includes('passwordHash'), false)
    assert.equal(exported.text.includes('correct horse'), false)

    const other = await api('/api/account/export', { cookie: grace })
    assert.equal(other.status, 200)
    const otherBody = other.body as {
      account?: { username?: string }
      subjects?: { modules?: unknown[] }
      checkIns?: unknown[]
    }
    assert.equal(otherBody.account?.username, 'export_grace')
    assert.deepEqual(otherBody.subjects?.modules, [])
    assert.deepEqual(otherBody.checkIns, [])
    assert.equal(other.text.includes('ada only'), false)
    assert.equal(other.text.includes('Biology'), false)
  })
})
