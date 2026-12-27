import { randomBytes } from 'node:crypto'

import { UniqueConstraintError } from '../storage/errors.js'
import { IdentityError, type AuthClient } from './accounts.js'
import { rateLimitMessage } from './auth-limits.js'
import { unlimitedAuthRateLimiter, type AuthRateLimiter } from './auth-rate-limit.js'
import { tokenHash } from './cookies.js'
import { INVALID_MESSAGE, parseForgotPassword, parseResetPassword } from './fields.js'
import type { Mailer } from './mail.js'
import { hashPassword } from './passwords.js'
import type { AccountRecord, AccountRepository, PasswordResetRepository, SessionRepository } from './repository.js'

export const RESET_TOKEN_TTL_MS = 30 * 60 * 1000
export const RESET_EXPIRES_MINUTES = 30
export const FORGOT_PASSWORD_OK =
  'If an account exists for that email, we sent a reset link.'
export const RESET_LINK_INVALID = 'This reset link is invalid or has expired.'

export type ForgotPasswordResult = {
  ok: true
  message: string
}

export type ResetPasswordResult = {
  ok: true
}

export type PasswordResetService = {
  requestReset(body: unknown, client?: AuthClient): Promise<ForgotPasswordResult>
  completeReset(body: unknown, client?: AuthClient): Promise<ResetPasswordResult>
}

export type PasswordResetDeps = {
  accounts: AccountRepository
  sessions: SessionRepository
  tokens: PasswordResetRepository
  mailer: Mailer
  publicBaseUrl: string
  limits?: AuthRateLimiter
  now?: () => number
}

const dummyPasswordHash = hashPassword('not-a-student-password')

export function createPasswordReset(deps: PasswordResetDeps): PasswordResetService {
  const limits = deps.limits ?? unlimitedAuthRateLimiter
  const now = deps.now ?? Date.now

  return {
    requestReset(body, client) {
      return requestReset(deps, limits, now, body, client)
    },
    completeReset(body, client) {
      return completeReset(deps, limits, now, body, client)
    },
  }
}

async function requestReset(
  deps: PasswordResetDeps,
  limits: AuthRateLimiter,
  now: () => number,
  body: unknown,
  client?: AuthClient,
): Promise<ForgotPasswordResult> {
  const parsed = parseForgotPassword(body)
  if (!parsed.ok) throw new IdentityError(400, 'invalid', parsed.errors, INVALID_MESSAGE)

  const ip = clientIp(client)
  const decision = limits.beginForgotPassword(parsed.value.emailKey, ip)
  if (decision.limited) throw tooManyAttempts(decision.retryAfterSeconds)

  const token = randomBytes(32).toString('base64url')
  const hashed = tokenHash(token)
  const createdAt = new Date(now()).toISOString()
  const expiresAt = new Date(now() + RESET_TOKEN_TTL_MS).toISOString()

  deps.tokens.deleteExpired(createdAt)
  const account = eligibleAccount(deps.accounts, parsed.value.emailKey)
  if (!account) {
    await dummyPasswordHash
    await deps.mailer.pretendSend()
    return genericForgotSuccess()
  }

  const resetUrl = resetLink(deps.publicBaseUrl, token)
  try {
    deps.tokens.transaction(() => {
      deps.tokens.deleteByAccountId(account.id)
      deps.tokens.insert({
        tokenHash: hashed,
        accountId: account.id,
        expiresAt,
        createdAt,
      })
    })
  } catch (error) {
    if (!(error instanceof UniqueConstraintError)) throw error
    await dummyPasswordHash
    await deps.mailer.pretendSend()
    return genericForgotSuccess()
  }

  if (resetUrl) {
    try {
      await deps.mailer.sendPasswordReset({
        to: account.email,
        resetUrl,
        locale: parsed.value.locale,
        expiresMinutes: RESET_EXPIRES_MINUTES,
      })
    } catch {
      console.error('password reset email failed')
    }
  } else {
    await dummyPasswordHash
    await deps.mailer.pretendSend()
  }

  return genericForgotSuccess()
}

async function completeReset(
  deps: PasswordResetDeps,
  limits: AuthRateLimiter,
  now: () => number,
  body: unknown,
  client?: AuthClient,
): Promise<ResetPasswordResult> {
  const parsed = parseResetPassword(body)
  if (!parsed.ok) throw new IdentityError(400, 'invalid', parsed.errors, INVALID_MESSAGE)

  const decision = limits.beginResetPassword(clientIp(client))
  if (decision.limited) throw tooManyAttempts(decision.retryAfterSeconds)

  const hashed = tokenHash(parsed.value.token)
  const stored = deps.tokens.findByTokenHash(hashed)
  const at = now()
  if (!stored || Date.parse(stored.expiresAt) <= at) {
    if (stored) deps.tokens.deleteByTokenHash(hashed)
    await dummyPasswordHash
    throw invalidResetLink()
  }

  const account = deps.accounts.findById(stored.accountId)
  if (!account || account.isGuest) {
    deps.tokens.deleteByAccountId(stored.accountId)
    await dummyPasswordHash
    throw invalidResetLink()
  }

  const passwordHash = await hashPassword(parsed.value.password)
  const emailKey = claimedEmailKey(deps.accounts, account)

  try {
    deps.accounts.transaction(() => {
      const current = deps.tokens.findByTokenHash(hashed)
      if (!current || Date.parse(current.expiresAt) <= now()) {
        throw invalidResetLink()
      }
      const latest = deps.accounts.findById(account.id)
      if (!latest || latest.isGuest) throw invalidResetLink()
      deps.accounts.updatePassword(latest.id, passwordHash, {
        emailVerified: true,
        emailKey,
      })
      deps.tokens.deleteByAccountId(latest.id)
      deps.sessions.deleteByAccountId(latest.id)
    })
  } catch (error) {
    if (error instanceof IdentityError) throw error
    if (error instanceof UniqueConstraintError) {
      deps.accounts.transaction(() => {
        deps.accounts.updatePassword(account.id, passwordHash, { emailVerified: account.emailKey !== null })
        deps.tokens.deleteByAccountId(account.id)
        deps.sessions.deleteByAccountId(account.id)
      })
      return { ok: true }
    }
    throw error
  }

  return { ok: true }
}

function eligibleAccount(accounts: AccountRepository, emailKey: string): AccountRecord | null {
  const claimed = accounts.findByEmailKey(emailKey)
  if (claimed && !claimed.isGuest) return claimed
  return null
}

/**
 * Password accounts already hold `email_key`. A verified social account does
 * too. Claiming a free key here lets a reset prove ownership without taking
 * an address another account already verified.
 */
function claimedEmailKey(accounts: AccountRepository, account: AccountRecord): string | null {
  if (account.emailKey) return account.emailKey
  const key = account.email.trim().toLowerCase()
  if (key.length === 0) return null
  const owner = accounts.findByEmailKey(key)
  if (owner && owner.id !== account.id) return null
  return key
}

function resetLink(publicBaseUrl: string, token: string): string | null {
  if (publicBaseUrl.length === 0) return null
  return `${publicBaseUrl}/reset-password?token=${encodeURIComponent(token)}`
}

function genericForgotSuccess(): ForgotPasswordResult {
  return { ok: true, message: FORGOT_PASSWORD_OK }
}

function invalidResetLink(): IdentityError {
  return new IdentityError(400, 'invalid', { token: RESET_LINK_INVALID }, RESET_LINK_INVALID)
}

function tooManyAttempts(retryAfterSeconds: number): IdentityError {
  return new IdentityError(429, 'rate_limited', {}, rateLimitMessage(retryAfterSeconds), retryAfterSeconds)
}

function clientIp(client: AuthClient | undefined): string {
  const ip = client?.ip.trim() ?? ''
  return ip.length > 0 ? ip : 'unknown'
}
