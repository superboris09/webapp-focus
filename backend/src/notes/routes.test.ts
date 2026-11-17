import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, describe, it } from 'node:test'

import { createApp } from '../app.js'
import { startHttpServer } from '../http/server.js'
import { migrate } from '../storage/migrate.js'
import { migrationsDirectory } from '../storage/paths.js'
import { openSqliteDatabase } from '../storage/sqlite.js'
import { hashShareToken } from './library.js'
import { NOTES_ROOT } from './index.js'
import { multipart, pdfBytes } from './test-support.js'

const directory = mkdtempSync(join(tmpdir(), 'webapp-notes-routes-'))
const db = openSqliteDatabase(join(directory, 'app.db'))
migrate(db, migrationsDirectory)
const server = startHttpServer(createApp(db))
let base = ''

type JsonResult = {
  status: number
  body: unknown
  cookies: string[]
}

describe('notes routes', { concurrency: false }, () => {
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

  it('denies anonymous access on every owner route and allows the public share view', async () => {
    const owner = await signup('routes_gate', 'routes-gate@example.com')
    const topic = await json('/api/notes/topics', {
      method: 'POST',
      cookie: owner.cookie,
      body: JSON.stringify({ name: 'Biology' }),
    })
    assert.equal(topic.status, 201)
    const topicId = idOf(topic.body)
    const documentId = await uploadPdf(owner.cookie, 'gate.pdf', topicId)

    const ownerRoutes: Array<[string, string, string | undefined]> = [
      ['GET', '/api/notes/topics', undefined],
      ['POST', '/api/notes/topics', JSON.stringify({ name: 'Guest' })],
      ['PATCH', `/api/notes/topics/${topicId}`, JSON.stringify({ name: 'Hijack' })],
      ['DELETE', `/api/notes/topics/${topicId}`, undefined],
      ['GET', '/api/notes/documents', undefined],
      ['POST', '/api/notes/documents', undefined],
      ['GET', `/api/notes/documents/${documentId}`, undefined],
      ['PATCH', `/api/notes/documents/${documentId}`, JSON.stringify({ name: 'hijack.pdf' })],
      ['DELETE', `/api/notes/documents/${documentId}`, undefined],
      ['POST', '/api/notes/documents/delete', JSON.stringify({ ids: [documentId] })],
      ['PUT', `/api/notes/documents/${documentId}/progress`, JSON.stringify({ page: 1, pageCount: 1, scrollRatio: null })],
      ['POST', `/api/notes/documents/${documentId}/share`, JSON.stringify({})],
      ['DELETE', `/api/notes/documents/${documentId}/share`, undefined],
      ['GET', `/api/notes/documents/${documentId}/file?kind=original`, undefined],
      ['GET', `/api/notes/documents/${documentId}/thumb`, undefined],
      ['POST', '/api/notes/study-sessions/heartbeat', JSON.stringify({ documentId, sliceId: topicId, clientStartedAt: '2026-11-11T08:00:00.000Z', seconds: 15 })],
      ['GET', '/api/notes/study-week?week=current&tz=Europe%2FBerlin', undefined],
    ]
    for (const [method, path, body] of ownerRoutes) {
      const result = await json(path, requestInit(method, body))
      assert.equal(result.status, 401, `${method} ${path}`)
      assert.deepEqual(result.body, { error: 'unauthenticated', message: 'Sign in to continue.' })
    }

    const missing = await json('/api/share/n/not-a-real-token')
    assert.equal(missing.status, 404)
    assert.deepEqual(missing.body, { error: 'not_found' })
    const deniedWrite = await json(`/api/share/n/${'a'.repeat(43)}`, { method: 'POST', body: '{}' })
    assert.equal(deniedWrite.status, 405)
    assert.deepEqual(deniedWrite.body, { error: 'method_not_allowed' })

    const share = await json(`/api/notes/documents/${documentId}/share`, {
      method: 'POST',
      cookie: owner.cookie,
      body: JSON.stringify({}),
      headers: { origin: 'http://127.0.0.1:5173' },
    })
    assert.equal(share.status, 201)
    const link = shareLink(share.body)
    const token = tokenOf(link.url)
    const pub = await json(`/api/share/n/${token}`)
    assert.equal(pub.status, 200)
    assert.equal(pub.body && typeof pub.body === 'object' && 'studentId' in pub.body, false)
    const file = await raw(`/api/share/n/${token}/file?kind=original`)
    assert.equal(file.status, 200)
    assert.equal(file.headers.get('x-content-type-options'), 'nosniff')
  })

  it('serves topics, documents, progress, and the original file for the owner only', async () => {
    const owner = await signup('routes_lib', 'routes-lib@example.com')
    const other = await signup('routes_lib_b', 'routes-lib-b@example.com')
    const topic = await json('/api/notes/topics', {
      method: 'POST',
      cookie: owner.cookie,
      body: JSON.stringify({ name: '  Biology  ' }),
    })
    assert.equal(topic.status, 201)
    const topicBody = asRecord(topic.body)
    assert.equal(topicBody.name, 'Biology')
    assert.equal(topicBody.sortOrder, 0)
    assert.equal(topicBody.documentCount, 0)
    const topicId = String(topicBody.id)

    const renamed = await json(`/api/notes/topics/${topicId}`, {
      method: 'PATCH',
      cookie: owner.cookie,
      body: JSON.stringify({ name: 'Life science', sortOrder: 3 }),
    })
    assert.equal(renamed.status, 200)
    assert.equal(asRecord(renamed.body).name, 'Life science')
    assert.equal(asRecord(renamed.body).sortOrder, 3)

    const blank = await json('/api/notes/topics', {
      method: 'POST',
      cookie: owner.cookie,
      body: JSON.stringify({ name: '   ' }),
    })
    assert.equal(blank.status, 400)
    assert.equal(asRecord(blank.body).error, 'invalid_body')

    const content = pdfBytes('routes-lib')
    const documentId = await uploadPdf(owner.cookie, 'lecture.pdf', topicId, content)
    const listed = await json(`/api/notes/documents?topicId=${topicId}`, { cookie: owner.cookie })
    assert.equal(listed.status, 200)
    const documents = asRecord(listed.body).documents
    assert.ok(Array.isArray(documents))
    assert.equal(documents.length, 1)
    const uncategorized = await json('/api/notes/documents?topicId=uncategorized', { cookie: owner.cookie })
    assert.deepEqual(asRecord(uncategorized.body).documents, [])

    const topics = await json('/api/notes/topics', { cookie: owner.cookie })
    assert.equal(asRecord(asRecord(topics.body).topics && (asRecord(topics.body).topics as unknown[])[0]).documentCount, 1)

    const halfway = await json(`/api/notes/documents/${documentId}/progress`, {
      method: 'PUT',
      cookie: owner.cookie,
      body: JSON.stringify({ page: null, pageCount: null, scrollRatio: 0.5 }),
    })
    assert.equal(halfway.status, 200)
    assert.equal(asRecord(halfway.body).percent, 50)
    assert.equal(asRecord(halfway.body).maxPercent, 50)

    const paged = await json(`/api/notes/documents/${documentId}/progress`, {
      method: 'PUT',
      cookie: owner.cookie,
      body: JSON.stringify({ page: 9, pageCount: 12, scrollRatio: null }),
    })
    assert.equal(asRecord(paged.body).percent, 75)
    assert.equal(asRecord(paged.body).maxPercent, 75)
    const back = await json(`/api/notes/documents/${documentId}/progress`, {
      method: 'PUT',
      cookie: owner.cookie,
      body: JSON.stringify({ page: 1, pageCount: 12, scrollRatio: null }),
    })
    assert.equal(asRecord(back.body).percent, 8)
    assert.equal(asRecord(back.body).maxPercent, 75)

    const loaded = await json(`/api/notes/documents/${documentId}`, { cookie: owner.cookie })
    assert.equal(asRecord(asRecord(loaded.body).progress).maxPercent, 75)
    const moved = await json(`/api/notes/documents/${documentId}`, {
      method: 'PATCH',
      cookie: owner.cookie,
      body: JSON.stringify({ topicId: null, name: 'Renamed lecture.pdf' }),
    })
    assert.equal(moved.status, 200)
    assert.equal(asRecord(moved.body).topicId, null)
    assert.equal(asRecord(moved.body).name, 'Renamed lecture.pdf')

    const file = await raw(`/api/notes/documents/${documentId}/file?kind=original`, { cookie: owner.cookie })
    assert.equal(file.status, 200)
    assert.equal(file.headers.get('content-type'), 'application/pdf')
    assert.equal(file.headers.get('x-content-type-options'), 'nosniff')
    assert.equal(file.bytes.equals(content), true)
    const preview = await raw(`/api/notes/documents/${documentId}/file?kind=preview`, { cookie: owner.cookie })
    assert.equal(preview.status, 404)

    const foreignList = await json('/api/notes/documents', { cookie: other.cookie })
    assert.deepEqual(asRecord(foreignList.body).documents, [])
    const foreignTopic = await json(`/api/notes/documents?topicId=${topicId}`, { cookie: other.cookie })
    assert.equal(foreignTopic.status, 404)
    assert.deepEqual(foreignTopic.body, { error: 'not_found' })
    for (const [method, path, body] of [
      ['GET', `/api/notes/documents/${documentId}`, undefined],
      ['PATCH', `/api/notes/documents/${documentId}`, JSON.stringify({ topicId: null })],
      ['PUT', `/api/notes/documents/${documentId}/progress`, JSON.stringify({ page: 1, pageCount: 1, scrollRatio: null })],
      ['POST', `/api/notes/documents/${documentId}/share`, JSON.stringify({})],
      ['DELETE', `/api/notes/documents/${documentId}/share`, undefined],
      ['PATCH', `/api/notes/topics/${topicId}`, JSON.stringify({ name: 'Stolen' })],
      ['DELETE', `/api/notes/topics/${topicId}`, undefined],
    ] as const) {
      const result = await json(path, requestInit(method, body, other.cookie))
      assert.equal(result.status, 404, `${method} ${path}`)
      assert.deepEqual(result.body, { error: 'not_found' })
    }
    const foreignFile = await raw(`/api/notes/documents/${documentId}/file?kind=original`, { cookie: other.cookie })
    assert.equal(foreignFile.status, 404)
    const foreignThumb = await raw(`/api/notes/documents/${documentId}/thumb`, { cookie: other.cookie })
    assert.equal(foreignThumb.status, 404)

    const removedTopic = await json(`/api/notes/topics/${topicId}`, { method: 'DELETE', cookie: owner.cookie })
    assert.equal(removedTopic.status, 200)
    assert.equal(asRecord(removedTopic.body).movedDocumentCount, 0)

    const extra = await uploadPdf(owner.cookie, 'extra.pdf')
    const bulk = await json('/api/notes/documents/delete', {
      method: 'POST',
      cookie: owner.cookie,
      body: JSON.stringify({ ids: [documentId, extra, '00000000-0000-4000-8000-00000000ffff'] }),
    })
    assert.equal(bulk.status, 200)
    assert.deepEqual(asRecord(bulk.body).deleted, [documentId, extra])
    const gone = await json(`/api/notes/documents/${documentId}`, { cookie: owner.cookie })
    assert.equal(gone.status, 404)
  })

  it('creates, reads, and revokes a share link without exposing another note', async () => {
    const owner = await signup('routes_share', 'routes-share@example.com')
    const other = await signup('routes_share_b', 'routes-share-b@example.com')
    const content = pdfBytes('routes-share')
    const documentId = await uploadPdf(owner.cookie, 'shared.pdf', null, content)
    const second = await uploadPdf(owner.cookie, 'private.pdf')

    const tooLong = await json(`/api/notes/documents/${documentId}/share`, {
      method: 'POST',
      cookie: owner.cookie,
      body: JSON.stringify({ expiresInDays: 8 }),
    })
    assert.equal(tooLong.status, 400)
    assert.equal(asRecord(tooLong.body).error, 'invalid_body')

    const created = await json(`/api/notes/documents/${documentId}/share`, {
      method: 'POST',
      cookie: owner.cookie,
      body: JSON.stringify({ expiresInDays: 7 }),
      headers: { origin: 'http://127.0.0.1:5173' },
    })
    assert.equal(created.status, 201)
    const link = shareLink(created.body)
    assert.equal(link.url.startsWith(`http://127.0.0.1:5173/share/n/`), true)
    const expiresAt = new Date(link.expiresAt)
    assert.equal(Number.isNaN(expiresAt.getTime()), false)
    const token = tokenOf(link.url)
    assert.equal(token.length, 43)

    const again = await json(`/api/notes/documents/${documentId}/share`, {
      method: 'POST',
      cookie: owner.cookie,
      body: JSON.stringify({}),
      headers: { origin: 'http://127.0.0.1:5173' },
    })
    const secondToken = tokenOf(shareLink(again.body).url)
    assert.notEqual(secondToken, token)

    const pub = await json(`/api/share/n/${token}`)
    assert.equal(pub.status, 200)
    const published = asRecord(pub.body)
    const publishedDocument = asRecord(published.document)
    assert.deepEqual(Object.keys(published).sort(), ['document', 'expiresAt'])
    assert.deepEqual(Object.keys(publishedDocument).sort(), [
      'ext',
      'mime',
      'name',
      'previewPdfAvailable',
      'status',
      'thumbAvailable',
    ])
    assert.equal(publishedDocument.name, 'shared.pdf')
    assert.equal(publishedDocument.ext, 'pdf')
    assert.equal(publishedDocument.mime, 'application/pdf')
    assert.equal(published.expiresAt, link.expiresAt)
    assert.equal(typeof publishedDocument.previewPdfAvailable, 'boolean')
    assert.equal(typeof publishedDocument.thumbAvailable, 'boolean')
    const file = await raw(`/api/share/n/${token}/file?kind=original`)
    assert.equal(file.status, 200)
    assert.equal(file.bytes.equals(content), true)
    const otherNote = await json(`/api/share/n/${token}`)
    assert.equal(JSON.stringify(otherNote.body).includes(second), false)
    assert.equal(JSON.stringify(pub.body).includes('studentId'), false)

    const hijack = await json(`/api/notes/documents/${documentId}/share`, { method: 'DELETE', cookie: other.cookie })
    assert.equal(hijack.status, 404)
    assert.equal((await json(`/api/share/n/${token}`)).status, 200)
    assert.equal((await json(`/api/share/n/${secondToken}`)).status, 200)

    db.run('UPDATE note_share_links SET expires_at = ? WHERE token_hash = ?', [
      '2020-01-01T00:00:00.000Z',
      hashShareToken(token),
    ])
    assert.equal((await json(`/api/share/n/${token}`)).status, 404)
    assert.equal((await raw(`/api/share/n/${token}/file?kind=original`)).status, 404)
    db.run('UPDATE note_share_links SET expires_at = ? WHERE token_hash = ?', [link.expiresAt, hashShareToken(token)])
    assert.equal((await json(`/api/share/n/${token}`)).status, 200)

    const revoked = await json(`/api/notes/documents/${documentId}/share`, { method: 'DELETE', cookie: owner.cookie })
    assert.equal(revoked.status, 200)
    assert.deepEqual(revoked.body, { ok: true })
    assert.equal((await json(`/api/share/n/${token}`)).status, 404)
    assert.equal((await json(`/api/share/n/${secondToken}`)).status, 404)
    assert.equal((await raw(`/api/share/n/${token}/file?kind=original`)).status, 404)

    const replaced = await json(`/api/notes/documents/${documentId}/share`, {
      method: 'POST',
      cookie: owner.cookie,
      body: JSON.stringify({}),
    })
    const replacedToken = tokenOf(shareLink(replaced.body).url)
    assert.equal((await json(`/api/share/n/${replacedToken}`)).status, 200)
    assert.equal(replaced.body && typeof replaced.body === 'object' && 'url' in replaced.body && String((replaced.body as { url: string }).url).startsWith('/share/n/'), true)

    const deleted = await json(`/api/notes/documents/${documentId}`, { method: 'DELETE', cookie: owner.cookie })
    assert.equal(deleted.status, 200)
    assert.equal((await json(`/api/share/n/${replacedToken}`)).status, 404)
    assert.equal((await json(`/api/notes/documents/${second}`, { cookie: owner.cookie })).status, 200)
  })

  it('records viewer heartbeats in the study week and keeps them on the owning student', async () => {
    const owner = await signup('routes_week', 'routes-week@example.com')
    const other = await signup('routes_week_b', 'routes-week-b@example.com')
    const documentId = await uploadPdf(owner.cookie, 'week.pdf')
    const sliceId = '00000000-0000-4000-8000-0000000000aa'
    const beat = await json('/api/notes/study-sessions/heartbeat', {
      method: 'POST',
      cookie: owner.cookie,
      body: JSON.stringify({
        documentId,
        sliceId,
        clientStartedAt: '2026-11-02T08:00:00.000Z',
        seconds: 500,
      }),
    })
    assert.equal(beat.status, 200)
    assert.deepEqual(beat.body, { id: sliceId, seconds: 120 })
    const repeat = await json('/api/notes/study-sessions/heartbeat', {
      method: 'POST',
      cookie: owner.cookie,
      body: JSON.stringify({ documentId, sliceId, seconds: 120 }),
    })
    assert.deepEqual(repeat.body, { id: sliceId, seconds: 120 })

    const stolen = await json('/api/notes/study-sessions/heartbeat', {
      method: 'POST',
      cookie: other.cookie,
      body: JSON.stringify({
        documentId,
        sliceId: '00000000-0000-4000-8000-0000000000bb',
        seconds: 15,
      }),
    })
    assert.equal(stolen.status, 404)
    assert.deepEqual(stolen.body, { error: 'not_found' })

    const week = await json('/api/notes/study-week?week=current&tz=Europe%2FBerlin', { cookie: owner.cookie })
    assert.equal(week.status, 200)
    const body = asRecord(week.body)
    assert.equal(body.timezone, 'Europe/Berlin')
    assert.equal(body.yMax, 10)
    assert.equal(body.yStep, 2)
    const days = body.days
    assert.ok(Array.isArray(days))
    assert.deepEqual(
      days.map((day) => asRecord(day).weekday),
      ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    )
    assert.equal(days.reduce((sum, day) => sum + Number(asRecord(day).viewerHours), 0), 120 / 3600)
    assert.equal(days.reduce((sum, day) => sum + Number(asRecord(day).lastWeekViewerHours), 0), 0)

    const otherWeek = await json('/api/notes/study-week?week=current&tz=Europe%2FBerlin', { cookie: other.cookie })
    const otherDays = asRecord(otherWeek.body).days
    assert.ok(Array.isArray(otherDays))
    assert.equal(otherDays.reduce((sum, day) => sum + Number(asRecord(day).viewerHours), 0), 0)

    const badZone = await json('/api/notes/study-week?week=current&tz=Not%2FAZone', { cookie: owner.cookie })
    assert.equal(badZone.status, 400)
    assert.equal(asRecord(badZone.body).error, 'invalid_query')
    const fallback = await json('/api/notes/study-week?week=current&tz=Europe%2FBerlin', { cookie: owner.cookie })
    assert.equal(fallback.status, 200)
  })
})

async function json(path: string, init: RequestInit & { cookie?: string } = {}): Promise<JsonResult> {
  const headers = new Headers(init.headers)
  if (init.cookie) headers.set('cookie', init.cookie)
  if (init.body !== undefined && typeof init.body === 'string' && !headers.has('content-type')) {
    headers.set('content-type', 'application/json')
  }
  const response = await fetch(`${base}${path}`, { ...init, headers })
  const text = await response.text()
  return {
    status: response.status,
    body: text ? (JSON.parse(text) as unknown) : null,
    cookies: response.headers.getSetCookie(),
  }
}

async function raw(path: string, init: RequestInit & { cookie?: string } = {}): Promise<{ status: number; bytes: Buffer; headers: Headers }> {
  const headers = new Headers(init.headers)
  if (init.cookie) headers.set('cookie', init.cookie)
  const response = await fetch(`${base}${path}`, { ...init, headers })
  return { status: response.status, bytes: Buffer.from(await response.arrayBuffer()), headers: response.headers }
}

async function signup(username: string, email: string): Promise<{ cookie: string }> {
  const created = await json('/api/signup', {
    method: 'POST',
    body: JSON.stringify({ username, email, password: 'long-enough' }),
  })
  assert.equal(created.status, 201, JSON.stringify(created.body))
  const header = created.cookies[0]
  assert.ok(header)
  const pair = header.split(';')[0]
  assert.ok(pair)
  return { cookie: pair }
}

async function uploadPdf(cookie: string, filename: string, topicId?: string | null, content = pdfBytes(filename)): Promise<string> {
  const parts = [
    ...(topicId ? [{ kind: 'field' as const, name: 'topicId', value: topicId }] : []),
    { kind: 'file' as const, filename, content },
  ]
  const form = multipart(parts)
  const created = await json('/api/notes/documents', {
    method: 'POST',
    cookie,
    body: new Uint8Array(form.body),
    headers: { 'content-type': form.contentType },
  })
  assert.equal(created.status, 201, JSON.stringify(created.body))
  const documents = asRecord(created.body).documents
  assert.ok(Array.isArray(documents))
  const id = asRecord(documents[0]).id
  assert.equal(typeof id, 'string')
  return String(id)
}

function asRecord(value: unknown): Record<string, unknown> {
  assert.ok(value && typeof value === 'object' && !Array.isArray(value))
  return value as Record<string, unknown>
}

function idOf(body: unknown): string {
  const id = asRecord(body).id
  assert.equal(typeof id, 'string')
  return String(id)
}

function shareLink(body: unknown): { url: string; expiresAt: string } {
  const record = asRecord(body)
  assert.equal(typeof record.url, 'string')
  assert.equal(typeof record.expiresAt, 'string')
  return { url: String(record.url), expiresAt: String(record.expiresAt) }
}

function requestInit(method: string, body?: string, cookie?: string): RequestInit & { cookie?: string } {
  const init: RequestInit & { cookie?: string } = { method }
  if (body !== undefined) init.body = body
  if (cookie !== undefined) init.cookie = cookie
  return init
}

function tokenOf(url: string): string {
  const token = url.split('/').pop()
  assert.equal(typeof token, 'string')
  assert.ok(token)
  return token
}
