import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'

import { requiredInteger } from '../storage/rows.js'
import { migrate } from '../storage/migrate.js'
import { migrationsDirectory } from '../storage/paths.js'
import { openSqliteDatabase, type SqliteDatabase } from '../storage/sqlite.js'
import { AUTH_LIMITS, type AuthLimitSettings } from './auth-limits.js'
import {
  authLimitKeys,
  createAuthRateLimiter,
  type AuthRateLimiter,
  type RateLimitDecision,
} from './auth-rate-limit.js'

const START = Date.parse('2026-06-01T00:00:00.000Z')

function withLimiter(
  run: (limiter: AuthRateLimiter, db: SqliteDatabase, clock: { now: number }) => void,
  limits?: AuthLimitSettings,
): void {
  const directory = mkdtempSync(join(tmpdir(), 'auth-limit-'))
  const db = openSqliteDatabase(join(directory, 'app.db'))
  try {
    migrate(db, migrationsDirectory)
    const clock = { now: START }
    const limiter = createAuthRateLimiter(db, {
      now: () => clock.now,
      ...(limits ? { limits } : {}),
    })
    run(limiter, db, clock)
  } finally {
    db.close()
    rmSync(directory, { recursive: true, force: true })
  }
}

function allow(decision: RateLimitDecision): void {
  assert.equal(decision.limited, false)
}

function deny(decision: RateLimitDecision, seconds: number): void {
  assert.equal(decision.limited, true)
  if (!decision.limited) return
  assert.equal(decision.retryAfterSeconds, seconds)
}

function repeat(times: number, run: () => void): void {
  for (let i = 0; i < times; i += 1) run()
}

function attempts(db: SqliteDatabase, bucket: string): number | null {
  const row = db.get('SELECT attempts, expires_at FROM auth_rate_limits WHERE bucket = ?', [bucket])
  if (!row) return null
  return requiredInteger(row, 'attempts')
}

describe('auth rate limit', () => {
  it('blocks the 11th failure for one email and address and does not move the window', () => {
    withLimiter((limiter, db, clock) => {
      const pair = authLimitKeys.loginPair('ada@example.com', '203.0.113.5')
      repeat(AUTH_LIMITS.loginAccountIp.limit, () => allow(limiter.beginLogin('ada@example.com', '203.0.113.5')))
      deny(limiter.beginLogin('ada@example.com', '203.0.113.5'), 15 * 60)
      const before = db.get('SELECT attempts, expires_at FROM auth_rate_limits WHERE bucket = ?', [pair])
      deny(limiter.beginLogin('ada@example.com', '203.0.113.5'), 15 * 60)
      const after = db.get('SELECT attempts, expires_at FROM auth_rate_limits WHERE bucket = ?', [pair])
      assert.equal(attempts(db, pair), AUTH_LIMITS.loginAccountIp.limit)
      assert.deepEqual(after, before)
      clock.now += AUTH_LIMITS.loginAccountIp.windowMs - 1
      deny(limiter.beginLogin('ada@example.com', '203.0.113.5'), 1)
      clock.now += 1
      allow(limiter.beginLogin('ada@example.com', '203.0.113.5'))
      assert.equal(attempts(db, pair), 1)
    })
  })

  it('keeps one email from being sprayed across addresses, and one address from locking every email', () => {
    withLimiter((limiter) => {
      repeat(10, () => allow(limiter.beginLogin('ada@example.com', '203.0.113.1')))
      deny(limiter.beginLogin('ada@example.com', '203.0.113.1'), 15 * 60)
      allow(limiter.beginLogin('grace@example.com', '203.0.113.1'))
      allow(limiter.beginLogin('ada@example.com', '203.0.113.2'))

      repeat(10, () => allow(limiter.beginLogin('spray@example.com', '203.0.113.10')))
      repeat(10, () => allow(limiter.beginLogin('spray@example.com', '203.0.113.11')))
      repeat(10, () => allow(limiter.beginLogin('spray@example.com', '203.0.113.12')))
      deny(limiter.beginLogin('spray@example.com', '203.0.113.13'), 15 * 60)
      allow(limiter.beginLogin('other@example.com', '203.0.113.13'))

      for (let index = 0; index < AUTH_LIMITS.loginIp.limit; index += 1) {
        allow(limiter.beginLogin(`wide-${index}@example.com`, '198.51.100.9'))
      }
      deny(limiter.beginLogin('wide-extra@example.com', '198.51.100.9'), 15 * 60)
      allow(limiter.beginLogin('wide-extra@example.com', '198.51.100.10'))
    })
  })

  it('clears only the email and address that signed in', () => {
    withLimiter((limiter, db) => {
      repeat(5, () => allow(limiter.beginLogin('ada@example.com', '203.0.113.1')))
      repeat(5, () => allow(limiter.beginLogin('ada@example.com', '203.0.113.2')))
      allow(limiter.beginLogin('ada@example.com', '203.0.113.1'))
      limiter.recordLoginSuccess('ada@example.com', '203.0.113.1')

      assert.equal(attempts(db, authLimitKeys.loginPair('ada@example.com', '203.0.113.1')), null)
      assert.equal(attempts(db, authLimitKeys.loginPair('ada@example.com', '203.0.113.2')), 5)
      assert.equal(attempts(db, authLimitKeys.loginAccount('ada@example.com')), 10)
      assert.equal(attempts(db, authLimitKeys.loginIp('203.0.113.1')), 5)

      repeat(AUTH_LIMITS.loginAccountIp.limit, () => allow(limiter.beginLogin('ada@example.com', '203.0.113.1')))
      deny(limiter.beginLogin('ada@example.com', '203.0.113.1'), 15 * 60)
    })
  })

  it('caps sign-up attempts per address and expires that window', () => {
    withLimiter((limiter, _db, clock) => {
      repeat(AUTH_LIMITS.signupIp.limit, () => allow(limiter.beginSignup('203.0.113.5')))
      deny(limiter.beginSignup('203.0.113.5'), 60 * 60)
      allow(limiter.beginSignup('203.0.113.6'))
      allow(limiter.beginLogin('ada@example.com', '203.0.113.5'))
      clock.now += AUTH_LIMITS.signupIp.windowMs
      allow(limiter.beginSignup('203.0.113.5'))
    })
  })

  it('caps forgot-password requests per email and per address', () => {
    withLimiter((limiter, _db, clock) => {
      repeat(AUTH_LIMITS.forgotPasswordEmail.limit, () =>
        allow(limiter.beginForgotPassword('ada@example.com', '203.0.113.21')),
      )
      deny(limiter.beginForgotPassword('ada@example.com', '203.0.113.22'), 60 * 60)
      allow(limiter.beginForgotPassword('bea@example.com', '203.0.113.21'))
      clock.now += AUTH_LIMITS.forgotPasswordEmail.windowMs
      allow(limiter.beginForgotPassword('ada@example.com', '203.0.113.21'))
    })
  })

  it('caps guest session creation per address and expires that window', () => {
    withLimiter((limiter, _db, clock) => {
      repeat(AUTH_LIMITS.guestIp.limit, () => allow(limiter.beginGuest('203.0.113.11')))
      deny(limiter.beginGuest('203.0.113.11'), 60 * 60)
      allow(limiter.beginGuest('203.0.113.12'))
      allow(limiter.beginSignup('203.0.113.11'))
      clock.now += AUTH_LIMITS.guestIp.windowMs
      allow(limiter.beginGuest('203.0.113.11'))
    })
  })

  it('caps OAuth attempts per address and expires that window', () => {
    withLimiter((limiter, _db, clock) => {
      repeat(AUTH_LIMITS.oauthIp.limit, () => allow(limiter.beginOAuth('203.0.113.8')))
      deny(limiter.beginOAuth('203.0.113.8'), 15 * 60)
      allow(limiter.beginOAuth('203.0.113.9'))
      allow(limiter.beginSignup('203.0.113.8'))
      clock.now += AUTH_LIMITS.oauthIp.windowMs
      allow(limiter.beginOAuth('203.0.113.8'))
    })
  })

  it('waits out the lock that lasts longest', () => {
    const limits: AuthLimitSettings = {
      ...AUTH_LIMITS,
      loginAccountIp: { limit: 1, windowMs: 60_000 },
      loginAccount: { limit: 1, windowMs: 5 * 60_000 },
      loginIp: { limit: 100, windowMs: 60_000 },
    }
    withLimiter((limiter, _db, clock) => {
      allow(limiter.beginLogin('ada@example.com', '203.0.113.5'))
      deny(limiter.beginLogin('ada@example.com', '203.0.113.5'), 5 * 60)
      clock.now += 61_000
      deny(limiter.beginLogin('ada@example.com', '203.0.113.5'), 4 * 60 - 1)
      clock.now += 4 * 60_000
      allow(limiter.beginLogin('ada@example.com', '203.0.113.5'))
    }, limits)
  })

  it('drops expired rows and never keeps more than the cap', () => {
    const limits: AuthLimitSettings = { ...AUTH_LIMITS, maxBuckets: 3 }
    withLimiter((limiter, db, clock) => {
      allow(limiter.beginSignup('203.0.113.1'))
      clock.now += AUTH_LIMITS.signupIp.windowMs
      allow(limiter.beginSignup('203.0.113.2'))
      assert.equal(attempts(db, authLimitKeys.signupIp('203.0.113.1')), null)
      assert.equal(attempts(db, authLimitKeys.signupIp('203.0.113.2')), 1)

      allow(limiter.beginSignup('203.0.113.3'))
      allow(limiter.beginSignup('203.0.113.4'))
      allow(limiter.beginSignup('203.0.113.5'))
      const count = db.get('SELECT COUNT(*) AS n FROM auth_rate_limits')
      assert.equal(count ? requiredInteger(count, 'n') : 0, 3)
    }, limits)
  })

  it('keeps a lockout after the database is closed and opened again', () => {
    const directory = mkdtempSync(join(tmpdir(), 'auth-limit-restart-'))
    const path = join(directory, 'app.db')
    const clock = { now: START }
    const db = openSqliteDatabase(path)
    try {
      migrate(db, migrationsDirectory)
      const limiter = createAuthRateLimiter(db, { now: () => clock.now })
      repeat(AUTH_LIMITS.loginAccountIp.limit, () => allow(limiter.beginLogin('ada@example.com', '203.0.113.5')))
      db.close()
      const reopened = openSqliteDatabase(path)
      try {
        const restored = createAuthRateLimiter(reopened, { now: () => clock.now })
        deny(restored.beginLogin('ada@example.com', '203.0.113.5'), 15 * 60)
      } finally {
        reopened.close()
      }
    } finally {
      rmSync(directory, { recursive: true, force: true })
    }
  })
})
