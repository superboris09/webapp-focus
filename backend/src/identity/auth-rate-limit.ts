import { requiredInteger, requiredText } from '../storage/rows.js'
import type { SqlDatabase } from '../storage/sql.js'
import { AUTH_LIMITS, type AuthLimitSettings } from './auth-limits.js'

/**
 * Counts failed sign-ins and sign-up attempts in SQLite.
 *
 * The app is one Node process, so a table in the database it already uses
 * is enough: a restart keeps an active lockout, and there is no second
 * store to drift out of date. Each update is one short transaction, and the
 * slow password hash stays outside that transaction. Expired rows are
 * deleted. If the table is still over the cap, the soonest-expiring rows
 * are removed, lowest counts first, so it cannot grow without bound.
 */

export type RateLimitDecision =
  | { limited: false }
  | { limited: true; retryAfterSeconds: number }

export type AuthRateLimiter = {
  /**
   * Reserve one failed sign-in for this username and address.
   * Returns a block when any of the three caps is already full.
   * A block does not add to the count and does not move the window.
   */
  beginLogin(emailKey: string, ip: string): RateLimitDecision
  /**
   * The password matched. Clears the username+address counter and removes
   * the reservation from the wider username and address counters.
   */
  recordLoginSuccess(emailKey: string, ip: string): void
  /** Reserve one sign-up attempt from this address. */
  beginSignup(ip: string): RateLimitDecision
  /** Reserve one OAuth start, callback, pending, or complete from this address. */
  beginOAuth(ip: string): RateLimitDecision
  /** Reserve one guest-session creation from this address. */
  beginGuest(ip: string): RateLimitDecision
  /**
   * Reserve one forgot-password request for this email and address.
   * A block does not add to the count and does not move the window.
   */
  beginForgotPassword(emailKey: string, ip: string): RateLimitDecision
  /** Reserve one reset-password attempt from this address. */
  beginResetPassword(ip: string): RateLimitDecision
}

export type AuthRateLimiterOptions = {
  now?: () => number
  limits?: AuthLimitSettings
}

/** Used by callers that are not the HTTP API, such as the in-memory identity test. */
export const unlimitedAuthRateLimiter: AuthRateLimiter = {
  beginLogin() {
    return { limited: false }
  },
  recordLoginSuccess() {},
  beginSignup() {
    return { limited: false }
  },
  beginOAuth() {
    return { limited: false }
  },
  beginGuest() {
    return { limited: false }
  },
  beginForgotPassword() {
    return { limited: false }
  },
  beginResetPassword() {
    return { limited: false }
  },
}

export const authLimitKeys = {
  loginPair(emailKey: string, ip: string): string {
    return key('login-pair', emailKey, ip)
  },
  loginAccount(emailKey: string): string {
    return key('login-account', emailKey)
  },
  loginIp(ip: string): string {
    return key('login-ip', ip)
  },
  signupIp(ip: string): string {
    return key('signup-ip', ip)
  },
  oauthIp(ip: string): string {
    return key('oauth-ip', ip)
  },
  guestIp(ip: string): string {
    return key('guest-ip', ip)
  },
  forgotPasswordIp(ip: string): string {
    return key('forgot-password-ip', ip)
  },
  forgotPasswordEmail(emailKey: string): string {
    return key('forgot-password-email', emailKey)
  },
  resetPasswordIp(ip: string): string {
    return key('reset-password-ip', ip)
  },
}

type BucketState = {
  attempts: number
  windowStartedAt: number
  expiresAt: number
}

export function createAuthRateLimiter(db: SqlDatabase, options?: AuthRateLimiterOptions): AuthRateLimiter {
  const now = options?.now ?? Date.now
  const limits = options?.limits ?? AUTH_LIMITS

  return {
    beginLogin(emailKey, ip) {
      return db.transaction(() => {
        const at = clock(now)
        deleteExpired(db, at)
        const pair = readBucket(db, authLimitKeys.loginPair(emailKey, ip), at, limits.loginAccountIp.windowMs)
        const account = readBucket(db, authLimitKeys.loginAccount(emailKey), at, limits.loginAccount.windowMs)
        const address = readBucket(db, authLimitKeys.loginIp(ip), at, limits.loginIp.windowMs)
        const blocked = blocking(
          [
            { state: pair, limit: limits.loginAccountIp.limit },
            { state: account, limit: limits.loginAccount.limit },
            { state: address, limit: limits.loginIp.limit },
          ],
          at,
        )
        if (blocked) return blocked
        writeBucket(db, authLimitKeys.loginPair(emailKey, ip), pair)
        writeBucket(db, authLimitKeys.loginAccount(emailKey), account)
        writeBucket(db, authLimitKeys.loginIp(ip), address)
        trimToMax(db, limits.maxBuckets)
        return { limited: false }
      })
    },

    recordLoginSuccess(emailKey, ip) {
      db.transaction(() => {
        const at = clock(now)
        deleteExpired(db, at)
        db.run('DELETE FROM auth_rate_limits WHERE bucket = ?', [authLimitKeys.loginPair(emailKey, ip)])
        unwind(db, authLimitKeys.loginAccount(emailKey))
        unwind(db, authLimitKeys.loginIp(ip))
        trimToMax(db, limits.maxBuckets)
      })
    },

    beginSignup(ip) {
      return db.transaction(() => {
        const at = clock(now)
        deleteExpired(db, at)
        const bucket = authLimitKeys.signupIp(ip)
        const state = readBucket(db, bucket, at, limits.signupIp.windowMs)
        const blocked = blocking([{ state, limit: limits.signupIp.limit }], at)
        if (blocked) return blocked
        writeBucket(db, bucket, state)
        trimToMax(db, limits.maxBuckets)
        return { limited: false }
      })
    },

    beginOAuth(ip) {
      return db.transaction(() => {
        const at = clock(now)
        deleteExpired(db, at)
        const bucket = authLimitKeys.oauthIp(ip)
        const state = readBucket(db, bucket, at, limits.oauthIp.windowMs)
        const blocked = blocking([{ state, limit: limits.oauthIp.limit }], at)
        if (blocked) return blocked
        writeBucket(db, bucket, state)
        trimToMax(db, limits.maxBuckets)
        return { limited: false }
      })
    },

    beginGuest(ip) {
      return db.transaction(() => {
        const at = clock(now)
        deleteExpired(db, at)
        const bucket = authLimitKeys.guestIp(ip)
        const state = readBucket(db, bucket, at, limits.guestIp.windowMs)
        const blocked = blocking([{ state, limit: limits.guestIp.limit }], at)
        if (blocked) return blocked
        writeBucket(db, bucket, state)
        trimToMax(db, limits.maxBuckets)
        return { limited: false }
      })
    },

    beginForgotPassword(emailKey, ip) {
      return db.transaction(() => {
        const at = clock(now)
        deleteExpired(db, at)
        const address = readBucket(db, authLimitKeys.forgotPasswordIp(ip), at, limits.forgotPasswordIp.windowMs)
        const email = readBucket(
          db,
          authLimitKeys.forgotPasswordEmail(emailKey),
          at,
          limits.forgotPasswordEmail.windowMs,
        )
        const blocked = blocking(
          [
            { state: address, limit: limits.forgotPasswordIp.limit },
            { state: email, limit: limits.forgotPasswordEmail.limit },
          ],
          at,
        )
        if (blocked) return blocked
        writeBucket(db, authLimitKeys.forgotPasswordIp(ip), address)
        writeBucket(db, authLimitKeys.forgotPasswordEmail(emailKey), email)
        trimToMax(db, limits.maxBuckets)
        return { limited: false }
      })
    },

    beginResetPassword(ip) {
      return db.transaction(() => {
        const at = clock(now)
        deleteExpired(db, at)
        const bucket = authLimitKeys.resetPasswordIp(ip)
        const state = readBucket(db, bucket, at, limits.resetPasswordIp.windowMs)
        const blocked = blocking([{ state, limit: limits.resetPasswordIp.limit }], at)
        if (blocked) return blocked
        writeBucket(db, bucket, state)
        trimToMax(db, limits.maxBuckets)
        return { limited: false }
      })
    },
  }
}

function key(kind: string, ...parts: string[]): string {
  return JSON.stringify([kind, ...parts])
}

function clock(now: () => number): number {
  const value = now()
  if (!Number.isFinite(value)) throw new Error('auth rate limit clock is not a finite time')
  return value
}

function fresh(at: number, windowMs: number): BucketState {
  return { attempts: 0, windowStartedAt: at, expiresAt: at + windowMs }
}

function readBucket(db: SqlDatabase, bucket: string, at: number, windowMs: number): BucketState {
  const row = db.get(
    `SELECT attempts, window_started_at, expires_at
     FROM auth_rate_limits
     WHERE bucket = ?`,
    [bucket],
  )
  if (!row) return fresh(at, windowMs)
  const expiresAt = Date.parse(requiredText(row, 'expires_at'))
  if (!Number.isFinite(expiresAt) || expiresAt <= at) return fresh(at, windowMs)
  const windowStartedAt = Date.parse(requiredText(row, 'window_started_at'))
  return {
    attempts: requiredInteger(row, 'attempts'),
    windowStartedAt: Number.isFinite(windowStartedAt) ? windowStartedAt : at,
    expiresAt,
  }
}

function writeBucket(db: SqlDatabase, bucket: string, state: BucketState): void {
  db.run(
    `INSERT INTO auth_rate_limits (bucket, attempts, window_started_at, expires_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT (bucket) DO UPDATE SET
       attempts = excluded.attempts,
       window_started_at = excluded.window_started_at,
       expires_at = excluded.expires_at`,
    [
      bucket,
      state.attempts + 1,
      new Date(state.windowStartedAt).toISOString(),
      new Date(state.expiresAt).toISOString(),
    ],
  )
}

function blocking(
  items: readonly { state: BucketState; limit: number }[],
  at: number,
): RateLimitDecision | null {
  let waitMs = 0
  let hit = false
  for (const item of items) {
    if (item.state.attempts < item.limit) continue
    if (item.state.expiresAt <= at) continue
    hit = true
    waitMs = Math.max(waitMs, item.state.expiresAt - at)
  }
  if (!hit) return null
  return { limited: true, retryAfterSeconds: Math.max(1, Math.ceil(waitMs / 1000)) }
}

function unwind(db: SqlDatabase, bucket: string): void {
  const row = db.get('SELECT attempts FROM auth_rate_limits WHERE bucket = ?', [bucket])
  if (!row) return
  const attempts = requiredInteger(row, 'attempts')
  if (attempts <= 1) {
    db.run('DELETE FROM auth_rate_limits WHERE bucket = ?', [bucket])
    return
  }
  db.run('UPDATE auth_rate_limits SET attempts = ? WHERE bucket = ?', [attempts - 1, bucket])
}

function deleteExpired(db: SqlDatabase, at: number): void {
  db.run('DELETE FROM auth_rate_limits WHERE expires_at <= ?', [new Date(at).toISOString()])
}

function trimToMax(db: SqlDatabase, maxBuckets: number): void {
  const row = db.get('SELECT COUNT(*) AS n FROM auth_rate_limits')
  const count = row ? requiredInteger(row, 'n') : 0
  if (count <= maxBuckets) return
  db.run(
    `DELETE FROM auth_rate_limits
     WHERE bucket IN (
       SELECT bucket
       FROM auth_rate_limits
       ORDER BY expires_at ASC, attempts ASC, bucket ASC
       LIMIT ?
     )`,
    [count - maxBuckets],
  )
}
