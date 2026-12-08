import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, describe, it } from 'node:test'

import { createApp } from '../app.js'
import { migrate } from '../storage/migrate.js'
import { migrationsDirectory } from '../storage/paths.js'
import { openSqliteDatabase } from '../storage/sqlite.js'
import { connectionIsSecure, productionTrustProxyWarning } from './request-security.js'
import { API_SECURITY_HEADERS } from './security-headers.js'
import { startHttpServer } from './server.js'

describe('https cookie', () => {
  it('marks the cookie Secure only when the trusted proxy says https', () => {
    assert.equal(
      connectionIsSecure({ forwardedProto: 'https', socketEncrypted: false, trustProxyHops: 0 }),
      false,
    )
    assert.equal(
      connectionIsSecure({ forwardedProto: 'https, http', socketEncrypted: false, trustProxyHops: 1 }),
      false,
    )
    assert.equal(
      connectionIsSecure({ forwardedProto: 'http, https', socketEncrypted: false, trustProxyHops: 1 }),
      true,
    )
    assert.equal(
      connectionIsSecure({ forwardedProto: undefined, socketEncrypted: true, trustProxyHops: 0 }),
      true,
    )
    assert.equal(productionTrustProxyWarning({}), null)
    assert.equal(productionTrustProxyWarning({ NODE_ENV: 'development' }), null)
    assert.equal(productionTrustProxyWarning({ NODE_ENV: 'production', TRUST_PROXY: '1' }), null)
    assert.match(productionTrustProxyWarning({ NODE_ENV: 'production' }) ?? '', /TRUST_PROXY=1/)
    assert.match(productionTrustProxyWarning({ NODE_ENV: 'production', TRUST_PROXY: '0' }) ?? '', /X-Forwarded-Proto/)
    assert.equal(API_SECURITY_HEADERS['X-Content-Type-Options'], 'nosniff')
    assert.match(API_SECURITY_HEADERS['Content-Security-Policy'] ?? '', /frame-ancestors 'none'/)
  })

  it('sets and clears a Secure cookie behind TRUST_PROXY=1', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'webapp-secure-'))
    const db = openSqliteDatabase(join(directory, 'app.db'))
    migrate(db, migrationsDirectory)
    const server = startHttpServer(createApp(db), { trustProxyHops: 1 })
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, '127.0.0.1', () => resolve())
    })
    const address = server.address()
    if (address === null || typeof address === 'string') throw new Error('expected a tcp port')
    const base = `http://127.0.0.1:${address.port}`
    try {
      const created = await fetch(`${base}/api/signup`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-Proto': 'http, https',
        },
        body: JSON.stringify({ username: 'secure_ada', email: 'secure-ada@example.com', password: 'correct horse' }),
      })
      const setCookie = created.headers.getSetCookie()[0] ?? ''
      assert.equal(created.status, 201)
      assert.match(setCookie, /HttpOnly/)
      assert.match(setCookie, /SameSite=Lax/)
      assert.match(setCookie, /Secure/)

      const spoofed = await fetch(`${base}/api/signup`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-Proto': 'https',
        },
        body: JSON.stringify({ username: 'spoof_ada', email: 'spoof-ada@example.com', password: 'correct horse' }),
      })
      // One trusted hop reads the rightmost value. A single client-supplied
      // value is that value, so a proxy that forgot to append is not this case.
      // With TRUST_PROXY=1 and only "https", the proxy is treated as having added it.
      assert.match(spoofed.headers.getSetCookie()[0] ?? '', /Secure/)

      const httpEdge = await fetch(`${base}/api/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-Proto': 'https, http',
        },
        body: JSON.stringify({ email: 'secure-ada@example.com', password: 'correct horse' }),
      })
      const loginCookie = httpEdge.headers.getSetCookie()[0] ?? ''
      assert.equal(loginCookie.includes('Secure'), false)
      const pair = loginCookie.split(';')[0] ?? ''
      const loggedOut = await fetch(`${base}/api/logout`, {
        method: 'POST',
        headers: { cookie: pair, 'X-Forwarded-Proto': 'https' },
      })
      assert.match(loggedOut.headers.getSetCookie()[0] ?? '', /Secure/)
      assert.match(loggedOut.headers.getSetCookie()[0] ?? '', /Max-Age=0/)
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()))
      })
      db.close()
      rmSync(directory, { recursive: true, force: true })
    }
  })
})

describe('secure cookie server lifecycle', () => {
  const directory = mkdtempSync(join(tmpdir(), 'webapp-secure-idle-'))
  const db = openSqliteDatabase(join(directory, 'idle.db'))
  migrate(db, migrationsDirectory)
  const server = startHttpServer(createApp(db), { trustProxyHops: 0 })

  before(async () => {
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, '127.0.0.1', () => resolve())
    })
  })

  after(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()))
    })
    db.close()
    rmSync(directory, { recursive: true, force: true })
  })

  it('keeps local http cookies usable', async () => {
    const address = server.address()
    if (address === null || typeof address === 'string') throw new Error('expected a tcp port')
    const created = await fetch(`http://127.0.0.1:${address.port}/api/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-Proto': 'https' },
      body: JSON.stringify({ username: 'local_ada', email: 'local-ada@example.com', password: 'correct horse' }),
    })
    const cookie = created.headers.getSetCookie()[0] ?? ''
    assert.equal(created.status, 201)
    assert.equal(cookie.includes('Secure'), false)
    assert.match(cookie, /HttpOnly/)
    assert.match(cookie, /SameSite=Lax/)
  })
})
