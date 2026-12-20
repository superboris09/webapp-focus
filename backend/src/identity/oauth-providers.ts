import { createHash, randomBytes } from 'node:crypto'

import type { OAuthProviderName, OAuthProviderSecrets, OAuthRuntimeConfig } from './oauth-config.js'
import { oauthRedirectUri } from './oauth-config.js'

export type SocialProfile = {
  providerUserId: string
  email: string | null
  emailVerified: boolean
  displayName: string | null
}

export type OAuthHttp = (
  url: string,
  init: { method: string; headers?: Record<string, string>; body?: string },
) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>

export type PkcePair = {
  verifier: string
  challenge: string
}

const GOOGLE_AUTH = 'https://accounts.google.com/o/oauth2/v2/auth'
const GOOGLE_TOKEN = 'https://oauth2.googleapis.com/token'
const GOOGLE_USERINFO = 'https://openidconnect.googleapis.com/v1/userinfo'
const FACEBOOK_GRAPH = 'v21.0'
const FACEBOOK_AUTH = `https://www.facebook.com/${FACEBOOK_GRAPH}/dialog/oauth`
const FACEBOOK_TOKEN = `https://graph.facebook.com/${FACEBOOK_GRAPH}/oauth/access_token`
const FACEBOOK_ME = `https://graph.facebook.com/${FACEBOOK_GRAPH}/me`

const PROVIDER_TIMEOUT_MS = 10_000

export function createPkcePair(): PkcePair {
  const verifier = randomBytes(32).toString('base64url')
  const challenge = createHash('sha256').update(verifier).digest('base64url')
  return { verifier, challenge }
}

export function randomOAuthToken(): string {
  return randomBytes(32).toString('base64url')
}

export function authorizationUrl(
  config: OAuthRuntimeConfig,
  provider: OAuthProviderName,
  secrets: OAuthProviderSecrets,
  input: { state: string; nonce: string; challenge: string },
): string {
  const redirectUri = oauthRedirectUri(config, provider)
  if (provider === 'google') {
    const url = new URL(GOOGLE_AUTH)
    url.searchParams.set('client_id', secrets.clientId)
    url.searchParams.set('redirect_uri', redirectUri)
    url.searchParams.set('response_type', 'code')
    url.searchParams.set('scope', 'openid email profile')
    url.searchParams.set('state', input.state)
    url.searchParams.set('nonce', input.nonce)
    url.searchParams.set('code_challenge', input.challenge)
    url.searchParams.set('code_challenge_method', 'S256')
    url.searchParams.set('prompt', 'select_account')
    return url.toString()
  }

  const url = new URL(FACEBOOK_AUTH)
  url.searchParams.set('client_id', secrets.clientId)
  url.searchParams.set('redirect_uri', redirectUri)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('scope', 'email,public_profile')
  url.searchParams.set('state', input.state)
  url.searchParams.set('code_challenge', input.challenge)
  url.searchParams.set('code_challenge_method', 'S256')
  return url.toString()
}

export async function exchangeAuthorizationCode(
  http: OAuthHttp,
  config: OAuthRuntimeConfig,
  provider: OAuthProviderName,
  secrets: OAuthProviderSecrets,
  input: { code: string; verifier: string },
): Promise<string | null> {
  const redirectUri = oauthRedirectUri(config, provider)
  if (provider === 'google') {
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code: input.code,
      redirect_uri: redirectUri,
      client_id: secrets.clientId,
      client_secret: secrets.clientSecret,
      code_verifier: input.verifier,
    })
    const payload = await readJson(http, GOOGLE_TOKEN, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: body.toString(),
    })
    return accessToken(payload)
  }

  const body = new URLSearchParams({
    client_id: secrets.clientId,
    client_secret: secrets.clientSecret,
    redirect_uri: redirectUri,
    code: input.code,
    code_verifier: input.verifier,
  })
  const payload = await readJson(http, FACEBOOK_TOKEN, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: body.toString(),
  })
  return accessToken(payload)
}

export async function fetchSocialProfile(
  http: OAuthHttp,
  provider: OAuthProviderName,
  accessTokenValue: string,
): Promise<SocialProfile | null> {
  if (provider === 'google') {
    const payload = await readJson(http, GOOGLE_USERINFO, {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessTokenValue}`, Accept: 'application/json' },
    })
    return googleProfile(payload)
  }

  const url = new URL(FACEBOOK_ME)
  url.searchParams.set('fields', 'id,name,email')
  const payload = await readJson(http, url.toString(), {
    method: 'GET',
    headers: { Authorization: `Bearer ${accessTokenValue}`, Accept: 'application/json' },
  })
  return facebookProfile(payload)
}

export function defaultOAuthHttp(): OAuthHttp {
  return async (url, init) => {
    const request: RequestInit = {
      method: init.method,
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
      redirect: 'error',
    }
    if (init.headers) request.headers = init.headers
    if (init.body !== undefined) request.body = init.body
    const response = await fetch(url, request)
    return {
      ok: response.ok,
      status: response.status,
      json: () => response.json() as Promise<unknown>,
    }
  }
}

async function readJson(
  http: OAuthHttp,
  url: string,
  init: { method: string; headers?: Record<string, string>; body?: string },
): Promise<unknown> {
  try {
    const response = await http(url, init)
    if (!response.ok) return null
    return await response.json()
  } catch {
    return null
  }
}

function accessToken(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null
  const token = (payload as { access_token?: unknown }).access_token
  return typeof token === 'string' && token.length > 0 ? token : null
}

function googleProfile(payload: unknown): SocialProfile | null {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null
  const record = payload as Record<string, unknown>
  const id = text(record.sub)
  if (!id) return null
  const email = text(record.email)
  return {
    providerUserId: id,
    email,
    emailVerified: record.email_verified === true && email !== null,
    displayName: text(record.name),
  }
}

function facebookProfile(payload: unknown): SocialProfile | null {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null
  const record = payload as Record<string, unknown>
  const id = text(record.id)
  if (!id) return null
  // Facebook does not report a verified-email flag on this endpoint.
  // The address is stored for a new account, and it is never used to merge.
  return {
    providerUserId: id,
    email: text(record.email),
    emailVerified: false,
    displayName: text(record.name),
  }
}

function text(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}
