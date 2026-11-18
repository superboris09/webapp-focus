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

type Thought = {
  id: string
  text: string
  bucket: string
  done: boolean
  noteDocumentId: string | null
  discardedFrom: string | null
  createdAt: string
  updatedAt: string
}

const directory = mkdtempSync(join(tmpdir(), 'webapp-brain-dump-'))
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

function thought(body: unknown): Thought {
  assert.ok(body && typeof body === 'object')
  const item = body as Partial<Thought>
  assert.equal(typeof item.id, 'string')
  assert.equal(typeof item.text, 'string')
  assert.equal(typeof item.bucket, 'string')
  assert.equal(typeof item.done, 'boolean')
  assert.equal(typeof item.createdAt, 'string')
  return item as Thought
}

function itemsOf(body: unknown): Thought[] {
  assert.ok(body && typeof body === 'object' && Array.isArray((body as { items?: unknown }).items))
  return (body as { items: unknown[] }).items.map((item) => thought(item))
}

describe('brain dump http', { concurrency: false }, () => {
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
    await application.notes.whenIdle()
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()))
    })
    db.close()
    rmSync(directory, { recursive: true, force: true })
  })

  it('requires a signed-in student', async () => {
    const missing = await api('/api/brain-dump')
    assert.equal(missing.status, 401)
    assert.deepEqual(missing.body, {
      error: 'unauthenticated',
      message: 'Sign in to continue.',
    })
    const posted = await api('/api/brain-dump', {
      method: 'POST',
      body: JSON.stringify({ text: 'a guest thought' }),
    })
    assert.equal(posted.status, 401)
  })

  it('creates, lists newest first, updates, sorts, and deletes only the owner', async () => {
    const ada = await signup('brain_ada', 'brain-ada@example.com')
    const grace = await signup('brain_grace', 'brain-grace@example.com')
    const olderAt = new Date(Date.now() - 60_000).toISOString()
    const newerAt = new Date().toISOString()

    const older = await api('/api/brain-dump', {
      method: 'POST',
      cookie: ada,
      body: JSON.stringify({ text: '  older thought  ', createdAt: olderAt }),
    })
    assert.equal(older.status, 201)
    const first = thought(older.body)
    assert.equal(first.text, 'older thought')
    assert.equal(first.bucket, 'inbox')
    assert.equal(first.done, false)
    assert.equal(first.noteDocumentId, null)
    assert.equal(first.createdAt, new Date(olderAt).toISOString())

    const newer = await api('/api/brain-dump', {
      method: 'POST',
      cookie: ada,
      body: JSON.stringify({ text: 'newer thought', createdAt: newerAt }),
    })
    assert.equal(newer.status, 201)
    const second = thought(newer.body)

    const listed = itemsOf((await api('/api/brain-dump', { cookie: ada })).body)
    assert.deepEqual(listed.map((item) => item.text), ['newer thought', 'older thought'])

    const inbox = itemsOf((await api('/api/brain-dump?bucket=inbox', { cookie: ada })).body)
    assert.equal(inbox.length, 2)

    const edited = await api(`/api/brain-dump/${second.id}`, {
      method: 'PATCH',
      cookie: ada,
      body: JSON.stringify({ text: '  newer, edited  ' }),
    })
    assert.equal(edited.status, 200)
    assert.equal(thought(edited.body).text, 'newer, edited')

    const task = await api(`/api/brain-dump/${first.id}`, {
      method: 'PATCH',
      cookie: ada,
      body: JSON.stringify({ bucket: 'task', done: true }),
    })
    assert.equal(task.status, 200)
    assert.equal(thought(task.body).bucket, 'task')
    assert.equal(thought(task.body).done, true)

    const tasks = itemsOf((await api('/api/brain-dump?bucket=task', { cookie: ada })).body)
    assert.deepEqual(tasks.map((item) => item.id), [first.id])

    const discarded = await api(`/api/brain-dump/${first.id}`, {
      method: 'PATCH',
      cookie: ada,
      body: JSON.stringify({ bucket: 'discarded' }),
    })
    assert.equal(discarded.status, 200)
    assert.equal(thought(discarded.body).bucket, 'discarded')
    assert.equal(thought(discarded.body).discardedFrom, 'task')
    assert.equal(thought(discarded.body).done, false)

    const restored = await api(`/api/brain-dump/${first.id}`, {
      method: 'PATCH',
      cookie: ada,
      body: JSON.stringify({ bucket: 'inbox' }),
    })
    assert.equal(restored.status, 200)
    assert.equal(thought(restored.body).bucket, 'inbox')
    assert.equal(thought(restored.body).discardedFrom, null)

    assert.deepEqual(itemsOf((await api('/api/brain-dump', { cookie: grace })).body), [])
    const stolen = await api(`/api/brain-dump/${second.id}`, {
      method: 'PATCH',
      cookie: grace,
      body: JSON.stringify({ text: 'mine' }),
    })
    assert.equal(stolen.status, 404)
    assert.deepEqual(stolen.body, { error: 'not_found', message: 'That thought is not in your inbox.' })
    const removedByGrace = await api(`/api/brain-dump/${second.id}`, { method: 'DELETE', cookie: grace })
    assert.equal(removedByGrace.status, 404)
    assert.equal(thought((await api(`/api/brain-dump/${second.id}`, {
      method: 'PATCH',
      cookie: ada,
      body: JSON.stringify({ text: 'still ada' }),
    })).body).text, 'still ada')

    const removed = await api(`/api/brain-dump/${first.id}`, { method: 'DELETE', cookie: ada })
    assert.equal(removed.status, 200)
    assert.deepEqual(removed.body, { ok: true })
    assert.equal(itemsOf((await api('/api/brain-dump', { cookie: ada })).body).some((item) => item.id === first.id), false)
    assert.equal((await api(`/api/brain-dump/${first.id}`, { method: 'DELETE', cookie: ada })).status, 404)
  })

  it('rejects empty, oversized, and nonsensical writes', async () => {
    const ada = await signup('brain_valid', 'brain-valid@example.com')
    const empty = await api('/api/brain-dump', { method: 'POST', cookie: ada, body: JSON.stringify({ text: '   ' }) })
    assert.equal(empty.status, 400)
    assert.equal((empty.body as { error?: string }).error, 'invalid_body')

    const tooLong = await api('/api/brain-dump', {
      method: 'POST',
      cookie: ada,
      body: JSON.stringify({ text: 'a'.repeat(2001) }),
    })
    assert.equal(tooLong.status, 400)

    const emoji = await api('/api/brain-dump', {
      method: 'POST',
      cookie: ada,
      body: JSON.stringify({ text: '🙂'.repeat(2000) }),
    })
    assert.equal(emoji.status, 201)
    assert.equal(thought(emoji.body).text, '🙂'.repeat(2000))

    const badDone = await api('/api/brain-dump', {
      method: 'POST',
      cookie: ada,
      body: JSON.stringify({ text: 'not a task', done: true }),
    })
    assert.equal(badDone.status, 400)

    const created = await api('/api/brain-dump', {
      method: 'POST',
      cookie: ada,
      body: JSON.stringify({ text: 'keep' }),
    })
    const id = thought(created.body).id
    const badBucket = await api(`/api/brain-dump/${id}`, {
      method: 'PATCH',
      cookie: ada,
      body: JSON.stringify({ bucket: 'later' }),
    })
    assert.equal(badBucket.status, 400)
    const emptyPatch = await api(`/api/brain-dump/${id}`, {
      method: 'PATCH',
      cookie: ada,
      body: JSON.stringify({}),
    })
    assert.equal(emptyPatch.status, 400)
    const malformed = await api('/api/brain-dump', { method: 'POST', cookie: ada, body: '{' })
    assert.equal(malformed.status, 400)
    assert.equal((await api('/api/brain-dump', { method: 'PUT', cookie: ada, body: '{}' })).status, 405)
    assert.equal((await api('/api/brain-dump?bucket=nope', { cookie: ada })).status, 400)
    assert.equal((await api('/api/brain-dump?bucket=inbox&bucket=task', { cookie: ada })).status, 400)
  })

  it('saves a sorted thought as a real note and keeps retries on the same id', async () => {
    const ada = await signup('brain_notes', 'brain-notes@example.com')
    const grace = await signup('brain_other', 'brain-other@example.com')
    const id = '00000000-0000-4000-8000-00000000b101'
    const created = await api('/api/brain-dump', {
      method: 'POST',
      cookie: ada,
      body: JSON.stringify({ id, text: 'Buy oat milk' }),
    })
    assert.equal(created.status, 201)
    const again = await api('/api/brain-dump', {
      method: 'POST',
      cookie: ada,
      body: JSON.stringify({ id, text: 'a different thought' }),
    })
    assert.equal(again.status, 201)
    assert.equal(thought(again.body).text, 'Buy oat milk')
    assert.equal(itemsOf((await api('/api/brain-dump', { cookie: ada })).body).filter((item) => item.id === id).length, 1)

    const conflict = await api('/api/brain-dump', {
      method: 'POST',
      cookie: grace,
      body: JSON.stringify({ id, text: 'Buy oat milk' }),
    })
    assert.equal(conflict.status, 409)

    const noted = await api(`/api/brain-dump/${id}`, {
      method: 'PATCH',
      cookie: ada,
      body: JSON.stringify({ bucket: 'note' }),
    })
    assert.equal(noted.status, 200)
    const saved = thought(noted.body)
    assert.equal(saved.bucket, 'note')
    assert.equal(typeof saved.noteDocumentId, 'string')
    assert.ok(saved.noteDocumentId)

    const documents = await api('/api/notes/documents', { cookie: ada })
    assert.equal(documents.status, 200)
    const notes = (documents.body as { documents: Array<{ id: string; name: string; ext: string }> }).documents
    const note = notes.find((document) => document.id === saved.noteDocumentId)
    assert.ok(note)
    assert.equal(note?.ext, 'md')
    assert.equal(note?.name, 'Buy oat milk.md')

    const file = await fetch(`${base}/api/notes/documents/${saved.noteDocumentId}/file?kind=original`, {
      headers: { cookie: ada },
    })
    assert.equal(file.status, 200)
    assert.match(await file.text(), /Buy oat milk/)
    const hidden = await fetch(`${base}/api/notes/documents/${saved.noteDocumentId}/file?kind=original`, {
      headers: { cookie: grace },
    })
    assert.equal(hidden.status, 404)
    await application.notes.whenIdle()
  })

  it('keeps two students apart when they capture at the same time', async () => {
    const ada = await signup('brain_race_a', 'brain-race-a@example.com')
    const grace = await signup('brain_race_b', 'brain-race-b@example.com')
    const [left, right] = await Promise.all([
      api('/api/brain-dump', { method: 'POST', cookie: ada, body: JSON.stringify({ text: 'ada at once' }) }),
      api('/api/brain-dump', { method: 'POST', cookie: grace, body: JSON.stringify({ text: 'grace at once' }) }),
    ])
    assert.equal(left.status, 201)
    assert.equal(right.status, 201)
    const adaTexts = itemsOf((await api('/api/brain-dump', { cookie: ada })).body).map((item) => item.text)
    const graceTexts = itemsOf((await api('/api/brain-dump', { cookie: grace })).body).map((item) => item.text)
    assert.equal(adaTexts.includes('ada at once'), true)
    assert.equal(adaTexts.includes('grace at once'), false)
    assert.equal(graceTexts.includes('grace at once'), true)
    assert.equal(graceTexts.includes('ada at once'), false)
  })
})
