import type { OAuthProviderName } from './oauth-config.js'

export type SocialIdentityRecord = {
  id: string
  accountId: string
  provider: OAuthProviderName
  providerUserId: string
  createdAt: string
}

export type OAuthStateRecord = {
  stateHash: string
  provider: OAuthProviderName
  codeVerifier: string
  nonce: string
  nextPath: string
  expiresAt: string
  createdAt: string
}

export type OAuthPendingRecord = {
  tokenHash: string
  provider: OAuthProviderName
  providerUserId: string
  email: string
  emailKey: string
  emailVerified: boolean
  suggestedUsername: string
  nextPath: string
  expiresAt: string
  createdAt: string
}

export interface SocialIdentityRepository {
  transaction<T>(fn: () => T): T
  insert(identity: SocialIdentityRecord): void
  findByProviderUser(provider: OAuthProviderName, providerUserId: string): SocialIdentityRecord | null
  findByAccountProvider(accountId: string, provider: OAuthProviderName): SocialIdentityRecord | null
}

export interface OAuthStateRepository {
  insert(state: OAuthStateRecord): void
  take(stateHash: string): OAuthStateRecord | null
  deleteExpired(nowIso: string): void
}

export interface OAuthPendingRepository {
  insert(pending: OAuthPendingRecord): void
  findByTokenHash(tokenHash: string): OAuthPendingRecord | null
  deleteByTokenHash(tokenHash: string): void
  deleteExpired(nowIso: string): void
}
