import { requiredInteger, requiredText } from '../storage/rows.js'
import type { SqlDatabase, SqlRow } from '../storage/sql.js'
import type { OAuthProviderName } from './oauth-config.js'
import type {
  OAuthPendingRecord,
  OAuthPendingRepository,
  OAuthStateRecord,
  OAuthStateRepository,
  SocialIdentityRecord,
  SocialIdentityRepository,
} from './oauth-repository.js'

export class SqliteSocialIdentityRepository implements SocialIdentityRepository {
  constructor(private readonly db: SqlDatabase) {}

  transaction<T>(fn: () => T): T {
    return this.db.transaction(fn)
  }

  insert(identity: SocialIdentityRecord): void {
    this.db.run(
      `INSERT INTO social_identities (id, account_id, provider, provider_user_id, created_at)
       VALUES (?, ?, ?, ?, ?)`,
      [identity.id, identity.accountId, identity.provider, identity.providerUserId, identity.createdAt],
    )
  }

  findByProviderUser(provider: OAuthProviderName, providerUserId: string): SocialIdentityRecord | null {
    return mapIdentity(
      this.db.get(
        `SELECT id, account_id, provider, provider_user_id, created_at
         FROM social_identities
         WHERE provider = ? AND provider_user_id = ?`,
        [provider, providerUserId],
      ),
    )
  }

  findByAccountProvider(accountId: string, provider: OAuthProviderName): SocialIdentityRecord | null {
    return mapIdentity(
      this.db.get(
        `SELECT id, account_id, provider, provider_user_id, created_at
         FROM social_identities
         WHERE account_id = ? AND provider = ?`,
        [accountId, provider],
      ),
    )
  }
}

export class SqliteOAuthStateRepository implements OAuthStateRepository {
  constructor(private readonly db: SqlDatabase) {}

  insert(state: OAuthStateRecord): void {
    this.db.run(
      `INSERT INTO oauth_states (
         state_hash, provider, code_verifier, nonce, next_path, expires_at, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        state.stateHash,
        state.provider,
        state.codeVerifier,
        state.nonce,
        state.nextPath,
        state.expiresAt,
        state.createdAt,
      ],
    )
  }

  take(stateHash: string): OAuthStateRecord | null {
    return this.db.transaction(() => {
      const row = this.db.get(
        `SELECT state_hash, provider, code_verifier, nonce, next_path, expires_at, created_at
         FROM oauth_states
         WHERE state_hash = ?`,
        [stateHash],
      )
      if (!row) return null
      this.db.run('DELETE FROM oauth_states WHERE state_hash = ?', [stateHash])
      return mapState(row)
    })
  }

  deleteExpired(nowIso: string): void {
    this.db.run('DELETE FROM oauth_states WHERE expires_at <= ?', [nowIso])
  }
}

export class SqliteOAuthPendingRepository implements OAuthPendingRepository {
  constructor(private readonly db: SqlDatabase) {}

  insert(pending: OAuthPendingRecord): void {
    this.db.run(
      `INSERT INTO oauth_pending (
         token_hash, provider, provider_user_id, email, email_key, email_verified,
         suggested_username, next_path, expires_at, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        pending.tokenHash,
        pending.provider,
        pending.providerUserId,
        pending.email,
        pending.emailKey,
        pending.emailVerified ? 1 : 0,
        pending.suggestedUsername,
        pending.nextPath,
        pending.expiresAt,
        pending.createdAt,
      ],
    )
  }

  findByTokenHash(tokenHash: string): OAuthPendingRecord | null {
    return mapPending(
      this.db.get(
        `SELECT token_hash, provider, provider_user_id, email, email_key, email_verified,
                suggested_username, next_path, expires_at, created_at
         FROM oauth_pending
         WHERE token_hash = ?`,
        [tokenHash],
      ),
    )
  }

  deleteByTokenHash(tokenHash: string): void {
    this.db.run('DELETE FROM oauth_pending WHERE token_hash = ?', [tokenHash])
  }

  deleteExpired(nowIso: string): void {
    this.db.run('DELETE FROM oauth_pending WHERE expires_at <= ?', [nowIso])
  }
}

function mapIdentity(row: SqlRow | undefined): SocialIdentityRecord | null {
  if (!row) return null
  const provider = requiredText(row, 'provider')
  if (provider !== 'google' && provider !== 'facebook') return null
  return {
    id: requiredText(row, 'id'),
    accountId: requiredText(row, 'account_id'),
    provider,
    providerUserId: requiredText(row, 'provider_user_id'),
    createdAt: requiredText(row, 'created_at'),
  }
}

function mapState(row: SqlRow): OAuthStateRecord | null {
  const provider = requiredText(row, 'provider')
  if (provider !== 'google' && provider !== 'facebook') return null
  return {
    stateHash: requiredText(row, 'state_hash'),
    provider,
    codeVerifier: requiredText(row, 'code_verifier'),
    nonce: requiredText(row, 'nonce'),
    nextPath: requiredText(row, 'next_path'),
    expiresAt: requiredText(row, 'expires_at'),
    createdAt: requiredText(row, 'created_at'),
  }
}

function mapPending(row: SqlRow | undefined): OAuthPendingRecord | null {
  if (!row) return null
  const provider = requiredText(row, 'provider')
  if (provider !== 'google' && provider !== 'facebook') return null
  return {
    tokenHash: requiredText(row, 'token_hash'),
    provider,
    providerUserId: requiredText(row, 'provider_user_id'),
    email: requiredText(row, 'email'),
    emailKey: requiredText(row, 'email_key'),
    emailVerified: requiredInteger(row, 'email_verified') === 1,
    suggestedUsername: requiredText(row, 'suggested_username'),
    nextPath: requiredText(row, 'next_path'),
    expiresAt: requiredText(row, 'expires_at'),
    createdAt: requiredText(row, 'created_at'),
  }
}
