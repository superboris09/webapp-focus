import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, describe, it } from 'node:test'

import { createApp } from '../app.js'
import { NOTES_ROOT } from '../notes/index.js'
import { multipart, pdfBytes } from '../notes/test-support.js'
import { migrate } from '../storage/migrate.js'
import { migrationsDirectory } from '../storage/paths.js'
import { openSqliteDatabase } from '../storage/sqlite.js'
import { startHttpServer } from './server.js'

type ApiResult = {
  status: number
  body: unknown
  cookies: string[]
}

const MODULE_ID = '00000000-0000-4000-8000-000000000111'
const TASK_ID = '00000000-0000-4000-8000-000000000222'
const OTHER_MODULE = '00000000-0000-4000-8000-000000000333'
const OTHER_TASK = '00000000-0000-4000-8000-000000000444'

describe('cross-user http isolation', { concurrency: false }, () => {
  const directory = mkdtempSync(join(tmpdir(), 'webapp-isolation-'))
  const db = openSqliteDatabase(join(directory, 'app.db'))
  migrate(db, migrationsDirectory)
  const server = startHttpServer(createApp(db))
  let base = ''

  async function api(path: string, init: RequestInit & { cookie?: string } = {}): Promise<ApiResult> {
    const { cookie, ...rest } = init
    const headers = new Headers(rest.headers)
    if (cookie) headers.set('cookie', cookie)
    if (rest.body !== undefined && !(rest.body instanceof Uint8Array) && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json')
    }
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

  async function uploadPdf(cookie: string, filename: string): Promise<string> {
    const form = multipart([{ kind: 'file', filename, content: pdfBytes(filename) }])
    const created = await api('/api/notes/documents', {
      method: 'POST',
      cookie,
      body: new Uint8Array(form.body),
      headers: { 'content-type': form.contentType },
    })
    assert.equal(created.status, 201)
    const id = (created.body as { documents?: Array<{ id?: string }> }).documents?.[0]?.id
    assert.equal(typeof id, 'string')
    return id as string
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
    await rm(NOTES_ROOT, { recursive: true, force: true })
  })

  it('keeps note study links and note hours on the owning student', async () => {
    const owner = await signup('iso_notes_a', 'iso-notes-a@example.com')
    const other = await signup('iso_notes_b', 'iso-notes-b@example.com')
    const topic = await api('/api/notes/topics', {
      method: 'POST',
      cookie: owner,
      body: JSON.stringify({ name: 'Owner topic' }),
    })
    assert.equal(topic.status, 201)
    const topicId = (topic.body as { id?: string }).id
    assert.equal(typeof topicId, 'string')
    const documentId = await uploadPdf(owner, 'owner.pdf')

    const linkedDocument = await api(`/api/notes/documents/${documentId}`, {
      method: 'PATCH',
      cookie: owner,
      body: JSON.stringify({ moduleId: MODULE_ID, taskId: TASK_ID }),
    })
    assert.equal(linkedDocument.status, 200)
    assert.equal((linkedDocument.body as { moduleId?: string }).moduleId, MODULE_ID)
    assert.equal((linkedDocument.body as { taskId?: string }).taskId, TASK_ID)

    const linkedTopic = await api(`/api/notes/topics/${topicId}`, {
      method: 'PATCH',
      cookie: owner,
      body: JSON.stringify({ moduleId: MODULE_ID, taskId: TASK_ID }),
    })
    assert.equal(linkedTopic.status, 200)
    assert.equal((linkedTopic.body as { moduleId?: string }).moduleId, MODULE_ID)

    const stolenDocument = await api(`/api/notes/documents/${documentId}`, {
      method: 'PATCH',
      cookie: other,
      body: JSON.stringify({ moduleId: OTHER_MODULE, taskId: OTHER_TASK }),
    })
    assert.equal(stolenDocument.status, 404)
    assert.deepEqual(stolenDocument.body, { error: 'not_found' })
    const stolenTopic = await api(`/api/notes/topics/${topicId}`, {
      method: 'PATCH',
      cookie: other,
      body: JSON.stringify({ moduleId: OTHER_MODULE, taskId: OTHER_TASK }),
    })
    assert.equal(stolenTopic.status, 404)
    assert.deepEqual(stolenTopic.body, { error: 'not_found' })

    const ownerDocument = await api(`/api/notes/documents/${documentId}`, { cookie: owner })
    assert.equal((ownerDocument.body as { moduleId?: string }).moduleId, MODULE_ID)
    assert.equal((ownerDocument.body as { taskId?: string }).taskId, TASK_ID)
    const ownerTopics = await api('/api/notes/topics', { cookie: owner })
    const ownerTopic = ((ownerTopics.body as { topics?: Array<{ id?: string; moduleId?: string }> }).topics ?? []).find(
      (item) => item.id === topicId,
    )
    assert.equal(ownerTopic?.moduleId, MODULE_ID)

    const sliceId = '00000000-0000-4000-8000-0000000000aa'
    const beat = await api('/api/notes/study-sessions/heartbeat', {
      method: 'POST',
      cookie: owner,
      body: JSON.stringify({ documentId, sliceId, seconds: 120 }),
    })
    assert.equal(beat.status, 200)

    const ownerPerf = await api('/api/performance?tz=UTC', { cookie: owner })
    assert.equal(ownerPerf.status, 200)
    const ownerTotals = (ownerPerf.body as { totals?: { notesMinutes?: number } }).totals
    assert.equal(ownerTotals?.notesMinutes, 2)
    const ownerLinks = (ownerPerf.body as { links?: Array<{ moduleId: string | null; notesMinutes: number }> }).links ?? []
    assert.equal(ownerLinks.some((row) => row.moduleId === MODULE_ID && row.notesMinutes === 2), true)

    const otherPerf = await api('/api/performance?tz=UTC', { cookie: other })
    assert.equal(otherPerf.status, 200)
    const otherTotals = (otherPerf.body as { totals?: { notesMinutes?: number } }).totals
    assert.equal(otherTotals?.notesMinutes, 0)
    const otherLinks = (otherPerf.body as { links?: Array<{ notesMinutes?: number }> }).links ?? []
    assert.equal(otherLinks.some((row) => (row.notesMinutes ?? 0) > 0), false)
    assert.equal(JSON.stringify(otherPerf.body).includes(documentId), false)
  })

  it('keeps one student from overwriting or reading another student check-in', async () => {
    const owner = await signup('iso_check_a', 'iso-check-a@example.com')
    const other = await signup('iso_check_b', 'iso-check-b@example.com')
    const id = '00000000-0000-4000-8000-00000000c401'
    const created = await api('/api/check-ins', {
      method: 'POST',
      cookie: owner,
      body: JSON.stringify({ id, energy: 'low', note: 'owner only', moduleId: MODULE_ID, taskId: TASK_ID }),
    })
    assert.equal(created.status, 201)

    const listed = await api('/api/check-ins', { cookie: other })
    assert.equal(listed.status, 200)
    assert.deepEqual((listed.body as { items?: unknown[] }).items, [])

    const stolen = await api('/api/check-ins', {
      method: 'POST',
      cookie: other,
      body: JSON.stringify({ id, energy: 'great', note: 'taken', moduleId: OTHER_MODULE, taskId: OTHER_TASK }),
    })
    assert.equal(stolen.status, 409)
    assert.deepEqual(stolen.body, {
      error: 'conflict',
      message: 'That check-in could not be saved. It is still here.',
    })
    assert.equal(JSON.stringify(stolen.body).includes('owner only'), false)

    const ownerItems = ((await api('/api/check-ins', { cookie: owner })).body as { items: Array<{ id: string; note: string | null; energy: string; moduleId: string | null }> }).items
    const saved = ownerItems.find((item) => item.id === id)
    assert.equal(saved?.note, 'owner only')
    assert.equal(saved?.energy, 'low')
    assert.equal(saved?.moduleId, MODULE_ID)
  })

  it('hides another student focus sessions and their study links', async () => {
    const owner = await signup('iso_focus_a', 'iso-focus-a@example.com')
    const other = await signup('iso_focus_b', 'iso-focus-b@example.com')
    const started = await api('/api/focus-sessions', {
      method: 'POST',
      cookie: owner,
      body: JSON.stringify({ durationSeconds: 60, mode: 'work', moduleId: MODULE_ID, taskId: TASK_ID }),
    })
    assert.equal(started.status, 201)
    const session = started.body as { id?: string; moduleId?: string; taskId?: string }
    assert.equal(typeof session.id, 'string')
    assert.equal(session.moduleId, MODULE_ID)
    assert.equal(session.taskId, TASK_ID)

    const ownerList = await api('/api/focus-sessions?range=week', { cookie: owner })
    assert.equal(ownerList.status, 200)
    const ownerSessions = (ownerList.body as { sessions: Array<{ id: string; moduleId: string | null; taskId: string | null }> }).sessions
    const owned = ownerSessions.find((item) => item.id === session.id)
    assert.equal(owned?.moduleId, MODULE_ID)
    assert.equal(owned?.taskId, TASK_ID)

    const otherList = await api('/api/focus-sessions?range=week', { cookie: other })
    assert.equal(otherList.status, 200)
    const otherSessions = (otherList.body as { sessions: Array<{ id: string }> }).sessions
    assert.equal(otherSessions.some((item) => item.id === session.id), false)
    assert.equal(JSON.stringify(otherList.body).includes(MODULE_ID), false)

    const hidden = await api(`/api/focus-sessions/${encodeURIComponent(session.id ?? '')}`, { cookie: other })
    assert.equal(hidden.status, 404)
    assert.deepEqual(hidden.body, { error: 'not_found' })
    const visible = await api(`/api/focus-sessions/${encodeURIComponent(session.id ?? '')}`, { cookie: owner })
    assert.equal(visible.status, 200)
    assert.equal((visible.body as { id?: string }).id, session.id)
  })
})
