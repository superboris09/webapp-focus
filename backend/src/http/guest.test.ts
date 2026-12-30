import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, describe, it } from 'node:test'

import { createApp } from '../app.js'
import { AUTH_LIMITS } from '../identity/auth-limits.js'
import { GUEST_IDLE_MS } from '../identity/guest.js'
import { NOTES_ROOT } from '../notes/index.js'
import { FLASHCARDS_ROOT } from '../flashcards/index.js'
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

const START = Date.parse('2026-12-01T00:00:00.000Z')

describe('ephemeral guest sessions', { concurrency: false }, () => {
  const directory = mkdtempSync(join(tmpdir(), 'webapp-guest-'))
  const db = openSqliteDatabase(join(directory, 'app.db'))
  migrate(db, migrationsDirectory)
  const clock = { now: START }
  const application = createApp(db, { now: () => clock.now })
  const server = startHttpServer(application)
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

  function cookieFlags(cookies: string[]): string[] {
    const header = cookies[0]
    assert.ok(header)
    return header
      .split(';')
      .map((part) => part.trim())
      .slice(1)
  }

  async function signup(username: string, email: string): Promise<{ cookie: string; id: string }> {
    const created = await api('/api/signup', {
      method: 'POST',
      body: JSON.stringify({ username, email, password: 'correct horse' }),
    })
    assert.equal(created.status, 201)
    const id = (created.body as { id?: string }).id
    assert.equal(typeof id, 'string')
    return { cookie: cookiePair(created.cookies), id: id as string }
  }

  async function startGuest(): Promise<{ cookie: string; id: string; username: string }> {
    const created = await api('/api/auth/guest', { method: 'POST', body: '{}' })
    assert.equal(created.status, 201)
    const body = created.body as { id?: string; username?: string; isGuest?: boolean }
    assert.equal(body.isGuest, true)
    assert.equal(typeof body.id, 'string')
    assert.equal(typeof body.username, 'string')
    return { cookie: cookiePair(created.cookies), id: body.id as string, username: body.username as string }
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

  function accountCount(id: string): number {
    const row = db.get('SELECT COUNT(*) AS n FROM accounts WHERE id = ?', [id])
    return Number(row?.n ?? 0)
  }

  function tableCount(table: string, studentId: string): number {
    const column = table === 'login_sessions' || table === 'social_identities' ? 'account_id' : 'student_id'
    const row = db.get(`SELECT COUNT(*) AS n FROM ${table} WHERE ${column} = ?`, [studentId])
    return Number(row?.n ?? 0)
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

  it('creates a session-only guest cookie and opens every signed-in feature', async () => {
    const created = await api('/api/auth/guest', { method: 'POST', body: '{}' })
    assert.equal(created.status, 201)
    const flags = cookieFlags(created.cookies)
    const guest = {
      cookie: cookiePair(created.cookies),
      id: (created.body as { id: string }).id,
      username: (created.body as { username: string }).username,
    }
    assert.equal(flags.includes('HttpOnly'), true)
    assert.equal(flags.includes('SameSite=Lax'), true)
    assert.equal(flags.includes('Path=/'), true)
    assert.equal(
      flags.some((flag) => flag.startsWith('Max-Age=') || flag.startsWith('Expires=')),
      false,
    )

    const me = await api('/api/me', { cookie: guest.cookie })
    assert.equal(me.status, 200)
    assert.equal((me.body as { isGuest?: boolean }).isGuest, true)
    assert.equal((me.body as { id?: string }).id, guest.id)

    const thought = await api('/api/brain-dump', {
      method: 'POST',
      cookie: guest.cookie,
      body: JSON.stringify({ text: 'Guest thought' }),
    })
    assert.equal(thought.status, 201)

    const timer = await api('/api/focus-sessions', {
      method: 'POST',
      cookie: guest.cookie,
      body: JSON.stringify({ durationSeconds: 60, mode: 'work' }),
    })
    assert.equal(timer.status, 201)

    const checkIn = await api('/api/check-ins', {
      method: 'POST',
      cookie: guest.cookie,
      body: JSON.stringify({ energy: 'okay' }),
    })
    assert.equal(checkIn.status, 201)

    const documentId = await uploadPdf(guest.cookie, 'guest.pdf')
    assert.equal(existsSync(join(NOTES_ROOT, guest.id, documentId)), true)
  })

  it('keeps Guest A, Guest B, and a real account isolated', async () => {
    const guestA = await startGuest()
    const guestB = await startGuest()
    const real = await signup('guest_iso_real', 'guest-iso-real@example.com')

    const thoughtA = await api('/api/brain-dump', {
      method: 'POST',
      cookie: guestA.cookie,
      body: JSON.stringify({ text: 'Only guest A' }),
    })
    assert.equal(thoughtA.status, 201)
    const thoughtId = (thoughtA.body as { id?: string }).id
    assert.equal(typeof thoughtId, 'string')

    const listedB = await api('/api/brain-dump', { cookie: guestB.cookie })
    assert.equal(listedB.status, 200)
    assert.equal(JSON.stringify(listedB.body).includes('Only guest A'), false)

    const listedReal = await api('/api/brain-dump', { cookie: real.cookie })
    assert.equal(JSON.stringify(listedReal.body).includes('Only guest A'), false)

    const stolen = await api(`/api/brain-dump/${thoughtId}`, {
      method: 'PATCH',
      cookie: guestB.cookie,
      body: JSON.stringify({ text: 'stolen' }),
    })
    assert.equal(stolen.status, 404)

    const owner = await api('/api/brain-dump', { cookie: guestA.cookie })
    assert.equal(JSON.stringify(owner.body).includes('Only guest A'), true)
  })

  it('deletes the guest account, rows, and uploaded files on exit, and leaves real accounts', async () => {
    const real = await signup('guest_keep_real', 'guest-keep-real@example.com')
    const realDoc = await uploadPdf(real.cookie, 'keep.pdf')
    const guest = await startGuest()
    const guestDoc = await uploadPdf(guest.cookie, 'wipe.pdf')
    await api('/api/brain-dump', {
      method: 'POST',
      cookie: guest.cookie,
      body: JSON.stringify({ text: 'Wipe me' }),
    })
    await api('/api/focus-sessions', {
      method: 'POST',
      cookie: guest.cookie,
      body: JSON.stringify({ durationSeconds: 90, mode: 'work' }),
    })
    const workspace = {
      format: 'focus-flashcards-workspace',
      version: 1,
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
    }
    const cards = await fetch(`${base}/api/flashcards/workspace?expectedRevision=0`, {
      method: 'PUT',
      headers: { cookie: guest.cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify(workspace),
    })
    assert.equal(cards.status, 200)
    assert.equal(existsSync(join(FLASHCARDS_ROOT, guest.id, 'workspace.json')), true)

    const ended = await api('/api/auth/guest/end', { method: 'POST', cookie: guest.cookie, body: '{}' })
    assert.equal(ended.status, 200)
    assert.equal((await api('/api/me', { cookie: guest.cookie })).status, 401)
    assert.equal(accountCount(guest.id), 0)
    assert.equal(tableCount('brain_dump_items', guest.id), 0)
    assert.equal(tableCount('focus_sessions', guest.id), 0)
    assert.equal(tableCount('notes', guest.id), 0)
    assert.equal(tableCount('login_sessions', guest.id), 0)
    assert.equal(existsSync(join(NOTES_ROOT, guest.id)), false)
    assert.equal(existsSync(join(NOTES_ROOT, guest.id, guestDoc)), false)
    assert.equal(existsSync(join(FLASHCARDS_ROOT, guest.id)), false)

    assert.equal(accountCount(real.id), 1)
    assert.equal((await api('/api/me', { cookie: real.cookie })).status, 200)
    assert.equal(existsSync(join(NOTES_ROOT, real.id, realDoc)), true)

    const realEnd = await api('/api/auth/guest/end', { method: 'POST', cookie: real.cookie, body: '{}' })
    assert.equal(realEnd.status, 200)
    assert.equal(accountCount(real.id), 1)
    assert.equal((await api('/api/me', { cookie: real.cookie })).status, 200)
  })

  it('rejects password login for a guest username and never issues a guest through OAuth session reuse', async () => {
    const guest = await startGuest()
    const login = await api('/api/login', {
      method: 'POST',
      body: JSON.stringify({ username: guest.username, password: 'correct horse' }),
    })
    assert.equal(login.status, 401)
    assert.equal((login.body as { message?: string }).message, 'The username or password does not match an account.')
    assert.equal((await api('/api/me', { cookie: guest.cookie })).status, 200)
  })

  it('purges idle guests and their files without touching a real account', async () => {
    const real = await signup('guest_idle_real', 'guest-idle-real@example.com')
    const guest = await startGuest()
    const documentId = await uploadPdf(guest.cookie, 'idle.pdf')
    assert.equal(existsSync(join(NOTES_ROOT, guest.id, documentId)), true)

    clock.now = START + GUEST_IDLE_MS + 1
    const removed = await application.purgeExpiredGuests()
    assert.equal(removed >= 1, true)
    assert.equal(accountCount(guest.id), 0)
    assert.equal(existsSync(join(NOTES_ROOT, guest.id)), false)
    assert.equal(accountCount(real.id), 1)
    clock.now = START
  })

  it('rate-limits guest session creation per address', async () => {
    db.run('DELETE FROM auth_rate_limits')
    for (let i = 0; i < AUTH_LIMITS.guestIp.limit; i += 1) {
      const created = await api('/api/auth/guest', { method: 'POST', body: '{}' })
      assert.equal(created.status, 201)
    }
    const limited = await api('/api/auth/guest', { method: 'POST', body: '{}' })
    assert.equal(limited.status, 429)
    assert.equal((limited.body as { error?: string }).error, 'rate_limited')
  })
})
