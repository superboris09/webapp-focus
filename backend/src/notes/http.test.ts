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
import { NOTES_ROOT } from './index.js'
import { MAX_FILE_BYTES } from './domain.js'
import { multipart, pdfBytes } from './test-support.js'

const directory = mkdtempSync(join(tmpdir(), 'webapp-notes-http-'))
const db = openSqliteDatabase(join(directory, 'app.db'))
migrate(db, migrationsDirectory)
const server = startHttpServer(createApp(db))
let base = ''

type ApiResult = {
  status: number
  body: unknown
  cookies: string[]
}

async function api(path: string, init: RequestInit & { cookie?: string } = {}): Promise<ApiResult> {
  const headers = new Headers(init.headers)
  if (init.cookie) headers.set('cookie', init.cookie)
  const response = await fetch(`${base}${path}`, { ...init, headers })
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
  const pair = header.split(';')[0]
  assert.ok(pair)
  return pair
}

describe('notes http', () => {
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

  it('requires a signed-in student and hides another student\'s document', async () => {
    const guest = await api('/api/notes/documents', { method: 'POST', body: new Uint8Array(pdfBytes()) })
    assert.equal(guest.status, 401)
    assert.deepEqual(guest.body, { error: 'unauthenticated', message: 'Sign in to continue.' })

    const owner = await signup('notes_owner', 'notes-owner@example.com')
    const other = await signup('notes_other', 'notes-other@example.com')
    const form = multipart([{ kind: 'file', filename: 'lecture.pdf', content: pdfBytes('http') }])
    const created = await api('/api/notes/documents', {
      method: 'POST',
      cookie: owner.cookie,
      body: new Uint8Array(form.body),
      headers: { 'content-type': form.contentType },
    })
    assert.equal(created.status, 201)
    const body = created.body as { documents?: Array<{ id?: string; status?: string; ext?: string }>; errors?: unknown[] }
    assert.equal(body.documents?.length, 1)
    assert.equal(body.documents?.[0]?.status, 'processing')
    assert.equal(body.documents?.[0]?.ext, 'pdf')
    assert.deepEqual(body.errors, [])
    const id = body.documents?.[0]?.id
    assert.equal(typeof id, 'string')

    const missing = await api(`/api/notes/documents/${id}`, { cookie: other.cookie })
    assert.equal(missing.status, 404)
    assert.deepEqual(missing.body, { error: 'not_found' })
    const found = await api(`/api/notes/documents/${id}`, { cookie: owner.cookie })
    assert.equal(found.status, 200)
    assert.equal((found.body as { id?: string }).id, id)

    const listed = await api('/api/notes/documents', { cookie: owner.cookie })
    assert.equal(listed.status, 200)
    const documents = (listed.body as { documents?: Array<{ id?: string }> }).documents
    assert.equal(documents?.some((document) => document.id === id), true)
    const hidden = await api('/api/notes/documents', { cookie: other.cookie })
    assert.equal(hidden.status, 200)
    const hiddenDocuments = (hidden.body as { documents?: Array<{ id?: string }> }).documents
    assert.equal(hiddenDocuments?.some((document) => document.id === id), false)
    const method = await api('/api/notes/documents', { method: 'PUT', cookie: owner.cookie })
    assert.equal(method.status, 405)
    assert.deepEqual(method.body, { error: 'method_not_allowed' })
  })

  it('accepts a multipart body larger than the 16 KiB JSON limit', async () => {
    const owner = await signup('notes_large', 'notes-large@example.com')
    let jsonRejected = false
    try {
      const json = await api('/api/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: 'notes-large@example.com', password: 'p'.repeat(20 * 1024) }),
      })
      jsonRejected = json.status === 400
    } catch {
      // The JSON reader still destroys an oversized body, which resets the socket.
      jsonRejected = true
    }
    assert.equal(jsonRejected, true)

    const content = Buffer.concat([pdfBytes(), Buffer.alloc(20 * 1024, 0x20)])
    assert.equal(content.length > 16 * 1024, true)
    assert.equal(content.length < MAX_FILE_BYTES, true)
    const form = multipart([{ kind: 'file', filename: 'long.pdf', content }])
    const created = await api('/api/notes/documents', {
      method: 'POST',
      cookie: owner.cookie,
      body: new Uint8Array(form.body),
      headers: { 'content-type': form.contentType },
    })
    assert.equal(created.status, 201)
    const document = (created.body as { documents?: Array<{ sizeBytes?: number }> }).documents?.[0]
    assert.equal(document?.sizeBytes, content.length)
  })
})

async function signup(username: string, email: string): Promise<{ cookie: string }> {
  const created = await api('/api/signup', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, email, password: 'long-enough' }),
  })
  assert.equal(created.status, 201)
  return { cookie: cookiePair(created.cookies) }
}
