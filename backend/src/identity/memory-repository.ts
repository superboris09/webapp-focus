import { UniqueConstraintError } from '../storage/errors.js'
import type {
  AccountRecord,
  AccountRepository,
  PasswordResetRecord,
  PasswordResetRepository,
  SessionRecord,
  SessionRepository,
} from './repository.js'

export class MemoryAccountRepository implements AccountRepository {
  private readonly byId = new Map<string, AccountRecord>()

  transaction<T>(fn: () => T): T {
    return fn()
  }

  insert(account: AccountRecord): void {
    for (const existing of this.byId.values()) {
      if (account.emailKey !== null && existing.emailKey === account.emailKey) {
        throw new UniqueConstraintError('accounts.email_key')
      }
      if (existing.usernameKey === account.usernameKey) throw new UniqueConstraintError('accounts.username_key')
    }
    if (this.byId.has(account.id)) throw new UniqueConstraintError('accounts.id')
    this.byId.set(account.id, { ...account })
  }

  findById(id: string): AccountRecord | null {
    const account = this.byId.get(id)
    return account ? { ...account } : null
  }

  findByEmailKey(emailKey: string): AccountRecord | null {
    for (const account of this.byId.values()) {
      if (account.emailKey !== null && account.emailKey === emailKey) return { ...account }
    }
    return null
  }

  findByUsernameKey(usernameKey: string): AccountRecord | null {
    for (const account of this.byId.values()) {
      if (account.usernameKey === usernameKey) return { ...account }
    }
    return null
  }

  findGuests(): AccountRecord[] {
    return [...this.byId.values()].filter((account) => account.isGuest).map((account) => ({ ...account }))
  }

  deleteIfGuest(id: string): boolean {
    const existing = this.byId.get(id)
    if (!existing?.isGuest) return false
    this.byId.delete(id)
    return true
  }

  touchGuest(id: string, lastActiveAt: string): void {
    const existing = this.byId.get(id)
    if (!existing?.isGuest) return
    this.byId.set(id, { ...existing, lastActiveAt })
  }

  updatePassword(
    id: string,
    passwordHash: string,
    options?: { emailVerified?: boolean; emailKey?: string | null },
  ): void {
    const existing = this.byId.get(id)
    if (!existing || existing.isGuest) return
    const emailKey =
      options && Object.hasOwn(options, 'emailKey') ? (options.emailKey ?? null) : existing.emailKey
    if (emailKey !== null) {
      for (const other of this.byId.values()) {
        if (other.id !== id && other.emailKey === emailKey) {
          throw new UniqueConstraintError('accounts.email_key')
        }
      }
    }
    this.byId.set(id, {
      ...existing,
      passwordHash,
      emailVerified: options?.emailVerified === true ? true : existing.emailVerified,
      emailKey,
    })
  }
}

export class MemorySessionRepository implements SessionRepository {
  private readonly byHash = new Map<string, SessionRecord>()

  transaction<T>(fn: () => T): T {
    return fn()
  }

  insert(session: SessionRecord): void {
    if (this.byHash.has(session.tokenHash)) throw new UniqueConstraintError('login_sessions.token_hash')
    this.byHash.set(session.tokenHash, { ...session })
  }

  findByTokenHash(tokenHash: string): SessionRecord | null {
    const session = this.byHash.get(tokenHash)
    return session ? { ...session } : null
  }

  deleteByTokenHash(tokenHash: string): void {
    this.byHash.delete(tokenHash)
  }

  deleteByAccountId(accountId: string): void {
    for (const [hash, session] of this.byHash) {
      if (session.accountId === accountId) this.byHash.delete(hash)
    }
  }
}

export class MemoryPasswordResetRepository implements PasswordResetRepository {
  private readonly byHash = new Map<string, PasswordResetRecord>()

  transaction<T>(fn: () => T): T {
    return fn()
  }

  insert(record: PasswordResetRecord): void {
    if (this.byHash.has(record.tokenHash)) throw new UniqueConstraintError('password_reset_tokens.token_hash')
    this.byHash.set(record.tokenHash, { ...record })
  }

  findByTokenHash(tokenHash: string): PasswordResetRecord | null {
    const record = this.byHash.get(tokenHash)
    return record ? { ...record } : null
  }

  deleteByTokenHash(tokenHash: string): void {
    this.byHash.delete(tokenHash)
  }

  deleteByAccountId(accountId: string): void {
    for (const [hash, record] of this.byHash) {
      if (record.accountId === accountId) this.byHash.delete(hash)
    }
  }

  deleteExpired(nowIso: string): void {
    for (const [hash, record] of this.byHash) {
      if (record.expiresAt <= nowIso) this.byHash.delete(hash)
    }
  }
}
