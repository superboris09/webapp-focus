import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'

import { UniqueConstraintError } from '../storage/errors.js'
import { IdentityError, type AuthClient, type AuthResult, type IdentityService } from './accounts.js'
import {
  OAUTH_PENDING_COOKIE,
  OAUTH_STATE_COOKIE,
  clearCookie,
  readCookie,
  serializeCookie,
  tokenHash,
} from './cookies.js'
import { INVALID_MESSAGE, parseUsernameChoice } from './fields.js'
import { safeNextPath } from './next-path.js'
import {
  oauthProviderStatus,
  oauthPublicUrl,
  type OAuthProviderName,
  type OAuthProviderStatus,
  type OAuthRuntimeConfig,
} from './oauth-config.js'
import type {
  OAuthPendingRepository,
  OAuthStateRepository,
  SocialIdentityRepository,
} from './oauth-repository.js'
import {
  authorizationUrl,
  createPkcePair,
  defaultOAuthHttp,
  exchangeAuthorizationCode,
  fetchSocialProfile,
  randomOAuthToken,
  type OAuthHttp,
  type SocialProfile,
} from './oauth-providers.js'
import { hashPassword } from './passwords.js'
import type { AccountRecord, AccountRepository } from './repository.js'
import { suggestUsername, usernameCandidate } from './username-suggest.js'

const STATE_MAX_AGE_SECONDS = 10 * 60
const PENDING_MAX_AGE_SECONDS = 15 * 60
const OAUTH_FAILED = '/login?oauth=failed'
const OAUTH_UNVERIFIED = '/login?oauth=unverified'
const USERNAME_PATH = '/signup/username'

export type OAuthStartResult = {
  location: string
  cookies: string[]
}

export type OAuthCallbackResult = {
  location: string
  cookies: string[]
}

export type PendingSocialView = {
  suggestedUsername: string
  provider: OAuthProviderName
  nextPath: string
}

export type OAuthService = {
  providers(): OAuthProviderStatus
  start(provider: string, next: string | null, client?: AuthClient): OAuthStartResult
  callback(
    provider: string,
    query: URLSearchParams,
    cookieHeader: string | undefined,
    client?: AuthClient,
  ): Promise<OAuthCallbackResult>
  pending(cookieHeader: string | undefined): PendingSocialView | null
  complete(body: unknown, cookieHeader: string | undefined, client?: AuthClient): Promise<AuthResult & { cookies: string[] }>
}

export type OAuthServiceDeps = {
  config: OAuthRuntimeConfig
  identity: IdentityService
  accounts: AccountRepository
  identities: SocialIdentityRepository
  states: OAuthStateRepository
  pending: OAuthPendingRepository
  http?: OAuthHttp
  now?: () => number
}

export function createOAuth(deps: OAuthServiceDeps): OAuthService {
  const http = deps.http ?? defaultOAuthHttp()
  const now = deps.now ?? Date.now

  return {
    providers() {
      return oauthProviderStatus(deps.config)
    },

    start(providerName, next, client) {
      const provider = parseProvider(providerName)
      const secrets = provider ? secretsFor(deps.config, provider) : null
      if (!provider || !secrets) {
        return { location: oauthPublicUrl(deps.config, OAUTH_FAILED), cookies: [] }
      }

      const secure = client?.secure === true
      const state = randomOAuthToken()
      const pkce = createPkcePair()
      const createdAt = new Date(now()).toISOString()
      const expiresAt = new Date(now() + STATE_MAX_AGE_SECONDS * 1000).toISOString()
      deps.states.deleteExpired(createdAt)
      deps.states.insert({
        stateHash: tokenHash(state),
        provider,
        codeVerifier: pkce.verifier,
        // The callback reads the profile from the provider userinfo/Graph
        // endpoints and does not verify an id_token, so a nonce is unused.
        nonce: '',
        nextPath: safeNextPath(next),
        expiresAt,
        createdAt,
      })
      return {
        location: authorizationUrl(deps.config, provider, secrets, {
          state,
          challenge: pkce.challenge,
        }),
        cookies: [serializeCookie(OAUTH_STATE_COOKIE, state, STATE_MAX_AGE_SECONDS, secure)],
      }
    },

    async callback(providerName, query, cookieHeader, client) {
      const secure = client?.secure === true
      const fail = failRedirect(deps.config, secure)
      const provider = parseProvider(providerName)
      const secrets = provider ? secretsFor(deps.config, provider) : null
      if (!provider || !secrets) return fail

      if (query.get('error')) return fail

      const code = query.get('code')
      const state = query.get('state')
      const cookieState = readCookie(cookieHeader, OAUTH_STATE_COOKIE)
      if (!code || !state || !cookieState || !sameOAuthState(state, cookieState)) return fail

      const stored = deps.states.take(tokenHash(state))
      if (!stored || stored.provider !== provider) return fail
      if (Date.parse(stored.expiresAt) <= now()) return fail

      const access = await exchangeAuthorizationCode(http, deps.config, provider, secrets, {
        code,
        verifier: stored.codeVerifier,
      })
      if (!access) return fail

      const profile = await fetchSocialProfile(http, provider, access)
      if (!profile) return fail

      return finishProfile(deps, provider, profile, stored.nextPath, cookieHeader, secure, now)
    },

    pending(cookieHeader) {
      const token = readCookie(cookieHeader, OAUTH_PENDING_COOKIE)
      if (!token) return null
      const row = deps.pending.findByTokenHash(tokenHash(token))
      if (!row) return null
      if (Date.parse(row.expiresAt) <= now()) {
        deps.pending.deleteByTokenHash(row.tokenHash)
        return null
      }
      return {
        suggestedUsername: row.suggestedUsername,
        provider: row.provider,
        nextPath: row.nextPath,
      }
    },

    async complete(body, cookieHeader, client) {
      const token = readCookie(cookieHeader, OAUTH_PENDING_COOKIE)
      if (!token) throw new IdentityError(401, 'unauthenticated', {}, 'Sign in to continue.')
      const row = deps.pending.findByTokenHash(tokenHash(token))
      if (!row || Date.parse(row.expiresAt) <= now()) {
        if (row) deps.pending.deleteByTokenHash(row.tokenHash)
        throw new IdentityError(401, 'unauthenticated', {}, 'Sign in to continue.')
      }

      const parsed = parseUsernameChoice(body)
      if (!parsed.ok) throw new IdentityError(400, 'invalid', parsed.errors, INVALID_MESSAGE)

      if (deps.accounts.findByUsernameKey(parsed.value.usernameKey)) {
        throw usernameTakenError()
      }

      const existingIdentity = deps.identities.findByProviderUser(row.provider, row.providerUserId)
      if (existingIdentity) {
        const issued = deps.identity.issueSession(existingIdentity.accountId, cookieHeader, client?.secure === true)
        deps.pending.deleteByTokenHash(row.tokenHash)
        return {
          ...issued,
          cookies: sessionCookies(issued, client?.secure === true),
        }
      }

      const claimEmail = row.emailVerified === true
      if (claimEmail && deps.accounts.findByEmailKey(row.emailKey)) {
        throw new IdentityError(409, 'invalid', {}, 'Could not create that account. Try logging in.')
      }

      const passwordHash = await hashPassword(randomBytes(32).toString('base64url'))
      const student: AccountRecord = {
        id: randomUUID(),
        username: parsed.value.username,
        usernameKey: parsed.value.usernameKey,
        email: row.email,
        emailKey: claimEmail ? row.emailKey : null,
        emailVerified: claimEmail,
        passwordHash,
        createdAt: new Date(now()).toISOString(),
        isGuest: false,
        lastActiveAt: null,
        expiresAt: null,
      }

      try {
        deps.accounts.transaction(() => {
          if (deps.accounts.findByUsernameKey(parsed.value.usernameKey)) throw usernameTakenError()
          if (claimEmail && deps.accounts.findByEmailKey(row.emailKey)) {
            throw new IdentityError(409, 'invalid', {}, 'Could not create that account. Try logging in.')
          }
          deps.accounts.insert(student)
          deps.identities.insert({
            id: randomUUID(),
            accountId: student.id,
            provider: row.provider,
            providerUserId: row.providerUserId,
            createdAt: student.createdAt,
          })
        })
      } catch (error) {
        if (error instanceof IdentityError) throw error
        if (error instanceof UniqueConstraintError) {
          if (deps.accounts.findByUsernameKey(parsed.value.usernameKey)) throw usernameTakenError()
          throw new IdentityError(409, 'invalid', {}, 'Could not create that account. Try logging in.')
        }
        throw error
      }

      deps.pending.deleteByTokenHash(row.tokenHash)
      const issued = deps.identity.issueSession(student.id, cookieHeader, client?.secure === true)
      return { ...issued, cookies: sessionCookies(issued, client?.secure === true) }
    },
  }
}

async function finishProfile(
  deps: OAuthServiceDeps,
  provider: OAuthProviderName,
  profile: SocialProfile,
  nextPath: string,
  cookieHeader: string | undefined,
  secure: boolean,
  now: () => number,
): Promise<OAuthCallbackResult> {
  const fail = failRedirect(deps.config, secure)
  const linked = deps.identities.findByProviderUser(provider, profile.providerUserId)
  if (linked) {
    const issued = deps.identity.issueSession(linked.accountId, cookieHeader, secure)
    return successRedirect(deps.config, nextPath, issued, secure)
  }

  const email = usableEmail(profile.email)
  if (!email) return fail

  const existing = deps.accounts.findByEmailKey(email.key)
  if (existing) {
    // Auto-link only when both sides have a verified email. An unverified
    // local (or social) account must sign in with its own credentials first.
    if (!existing.emailVerified || !profile.emailVerified) {
      return existing.emailVerified ? fail : unverifiedRedirect(deps.config, secure)
    }
    const already = deps.identities.findByAccountProvider(existing.id, provider)
    if (already) return fail
    try {
      deps.identities.insert({
        id: randomUUID(),
        accountId: existing.id,
        provider,
        providerUserId: profile.providerUserId,
        createdAt: new Date(now()).toISOString(),
      })
    } catch (error) {
      if (!(error instanceof UniqueConstraintError)) throw error
      const raced = deps.identities.findByProviderUser(provider, profile.providerUserId)
      if (!raced || raced.accountId !== existing.id) return fail
    }
    const issued = deps.identity.issueSession(existing.id, cookieHeader, secure)
    return successRedirect(deps.config, nextPath, issued, secure)
  }

  const pendingToken = randomOAuthToken()
  const createdAt = new Date(now()).toISOString()
  deps.pending.deleteExpired(createdAt)
  deps.pending.insert({
    tokenHash: tokenHash(pendingToken),
    provider,
    providerUserId: profile.providerUserId,
    email: email.value,
    emailKey: email.key,
    emailVerified: profile.emailVerified,
    suggestedUsername: unusedSuggestion(deps.accounts, profile.displayName, email.value),
    nextPath: safeNextPath(nextPath),
    expiresAt: new Date(now() + PENDING_MAX_AGE_SECONDS * 1000).toISOString(),
    createdAt,
  })

  const next = safeNextPath(nextPath)
  const location = oauthPublicUrl(
    deps.config,
    `${USERNAME_PATH}?next=${encodeURIComponent(next)}`,
  )
  return {
    location,
    cookies: [
      clearCookie(OAUTH_STATE_COOKIE, secure),
      serializeCookie(OAUTH_PENDING_COOKIE, pendingToken, PENDING_MAX_AGE_SECONDS, secure),
    ],
  }
}

function unusedSuggestion(accounts: AccountRepository, displayName: string | null, email: string): string {
  const base = suggestUsername(displayName, email)
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const candidate = usernameCandidate(base, attempt)
    if (!accounts.findByUsernameKey(candidate.toLowerCase())) return candidate
  }
  return usernameCandidate(`student${randomBytes(3).toString('hex')}`, 0)
}

function usableEmail(email: string | null): { value: string; key: string } | null {
  if (!email) return null
  const value = email.trim()
  if (value.length === 0 || value.length > 254) return null
  if (value.includes('..') || !/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(value)) return null
  return { value, key: value.toLowerCase() }
}

function parseProvider(value: string): OAuthProviderName | null {
  if (value === 'google' || value === 'facebook') return value
  return null
}

function secretsFor(config: OAuthRuntimeConfig, provider: OAuthProviderName) {
  if (!oauthProviderStatus(config)[provider]) return null
  return provider === 'google' ? config.google : config.facebook
}

function sameOAuthState(state: string, cookieState: string): boolean {
  const left = Buffer.from(state)
  const right = Buffer.from(cookieState)
  if (left.length !== right.length) return false
  return timingSafeEqual(left, right)
}

function failRedirect(config: OAuthRuntimeConfig, secure: boolean): OAuthCallbackResult {
  return {
    location: oauthPublicUrl(config, OAUTH_FAILED),
    cookies: [clearCookie(OAUTH_STATE_COOKIE, secure), clearCookie(OAUTH_PENDING_COOKIE, secure)],
  }
}

function unverifiedRedirect(config: OAuthRuntimeConfig, secure: boolean): OAuthCallbackResult {
  return {
    location: oauthPublicUrl(config, OAUTH_UNVERIFIED),
    cookies: [clearCookie(OAUTH_STATE_COOKIE, secure), clearCookie(OAUTH_PENDING_COOKIE, secure)],
  }
}

function successRedirect(
  config: OAuthRuntimeConfig,
  nextPath: string,
  issued: AuthResult,
  secure: boolean,
): OAuthCallbackResult {
  const cookies = [clearCookie(OAUTH_STATE_COOKIE, secure), clearCookie(OAUTH_PENDING_COOKIE, secure)]
  if (issued.setCookie) cookies.push(issued.setCookie)
  return {
    location: oauthPublicUrl(config, safeNextPath(nextPath)),
    cookies,
  }
}

function sessionCookies(issued: AuthResult, secure: boolean): string[] {
  const cookies = [clearCookie(OAUTH_PENDING_COOKIE, secure), clearCookie(OAUTH_STATE_COOKIE, secure)]
  if (issued.setCookie) cookies.push(issued.setCookie)
  return cookies
}

function usernameTakenError(): IdentityError {
  return new IdentityError(409, 'invalid', { username: 'That username is already taken.' }, INVALID_MESSAGE)
}
