import { optionalText, requiredInteger, requiredText } from '../storage/rows.js'
import type { SqlDatabase, SqlRow } from '../storage/sql.js'
import type {
  AccountRecord,
  AccountRepository,
  PasswordResetRecord,
  PasswordResetRepository,
  SessionRecord,
  SessionRepository,
} from './repository.js'

export class SqliteAccountRepository implements AccountRepository {
  constructor(private readonly db: SqlDatabase) {}

  transaction<T>(fn: () => T): T {
    return this.db.transaction(fn)
  }

  insert(account: AccountRecord): void {
    this.db.run(
      `INSERT INTO accounts (
         id, username, username_key, email, email_key, email_verified, password_hash, created_at,
         is_guest, last_active_at, expires_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        account.id,
        account.username,
        account.usernameKey,
        account.email,
        account.emailKey,
        account.emailVerified ? 1 : 0,
        account.passwordHash,
        account.createdAt,
        account.isGuest ? 1 : 0,
        account.lastActiveAt,
        account.expiresAt,
      ],
    )
  }

  findById(id: string): AccountRecord | null {
    return mapAccount(this.db.get(`${SELECT_ACCOUNT} WHERE id = ?`, [id]))
  }

  findByEmailKey(emailKey: string): AccountRecord | null {
    return mapAccount(this.db.get(`${SELECT_ACCOUNT} WHERE email_key = ?`, [emailKey]))
  }

  findByUsernameKey(usernameKey: string): AccountRecord | null {
    return mapAccount(this.db.get(`${SELECT_ACCOUNT} WHERE username_key = ?`, [usernameKey]))
  }

  findGuests(): AccountRecord[] {
    return this.db
      .all(`${SELECT_ACCOUNT} WHERE is_guest = 1 ORDER BY created_at ASC, id ASC`)
      .map((row) => mapAccount(row))
      .filter((account): account is AccountRecord => account !== null)
  }

  deleteIfGuest(id: string): boolean {
    const existing = this.findById(id)
    if (!existing?.isGuest) return false
    this.db.run('DELETE FROM accounts WHERE id = ? AND is_guest = 1', [id])
    return this.findById(id) === null
  }

  touchGuest(id: string, lastActiveAt: string): void {
    this.db.run('UPDATE accounts SET last_active_at = ? WHERE id = ? AND is_guest = 1', [lastActiveAt, id])
  }

  updatePassword(
    id: string,
    passwordHash: string,
    options?: { emailVerified?: boolean; emailKey?: string | null },
  ): void {
    const existing = this.findById(id)
    if (!existing || existing.isGuest) return
    const emailVerified = options?.emailVerified === true ? 1 : existing.emailVerified ? 1 : 0
    const emailKey =
      options && Object.hasOwn(options, 'emailKey') ? (options.emailKey ?? null) : existing.emailKey
    this.db.run(
      `UPDATE accounts
       SET password_hash = ?, email_verified = ?, email_key = ?
       WHERE id = ? AND is_guest = 0`,
      [passwordHash, emailVerified, emailKey, id],
    )
  }
}

export class SqliteSessionRepository implements SessionRepository {
  constructor(private readonly db: SqlDatabase) {}

  transaction<T>(fn: () => T): T {
    return this.db.transaction(fn)
  }

  insert(session: SessionRecord): void {
    this.db.run(
      `INSERT INTO login_sessions (token_hash, account_id, expires_at, created_at)
       VALUES (?, ?, ?, ?)`,
      [session.tokenHash, session.accountId, session.expiresAt, session.createdAt],
    )
  }

  findByTokenHash(tokenHash: string): SessionRecord | null {
    const row = this.db.get(
      `SELECT token_hash, account_id, expires_at, created_at
       FROM login_sessions
       WHERE token_hash = ?`,
      [tokenHash],
    )
    if (!row) return null
    return {
      tokenHash: requiredText(row, 'token_hash'),
      accountId: requiredText(row, 'account_id'),
      expiresAt: requiredText(row, 'expires_at'),
      createdAt: requiredText(row, 'created_at'),
    }
  }

  deleteByTokenHash(tokenHash: string): void {
    this.db.run('DELETE FROM login_sessions WHERE token_hash = ?', [tokenHash])
  }

  deleteByAccountId(accountId: string): void {
    this.db.run('DELETE FROM login_sessions WHERE account_id = ?', [accountId])
  }
}

export class SqlitePasswordResetRepository implements PasswordResetRepository {
  constructor(private readonly db: SqlDatabase) {}

  transaction<T>(fn: () => T): T {
    return this.db.transaction(fn)
  }

  insert(record: PasswordResetRecord): void {
    this.db.run(
      `INSERT INTO password_reset_tokens (token_hash, account_id, expires_at, created_at)
       VALUES (?, ?, ?, ?)`,
      [record.tokenHash, record.accountId, record.expiresAt, record.createdAt],
    )
  }

  findByTokenHash(tokenHash: string): PasswordResetRecord | null {
    const row = this.db.get(
      `SELECT token_hash, account_id, expires_at, created_at
       FROM password_reset_tokens
       WHERE token_hash = ?`,
      [tokenHash],
    )
    if (!row) return null
    return {
      tokenHash: requiredText(row, 'token_hash'),
      accountId: requiredText(row, 'account_id'),
      expiresAt: requiredText(row, 'expires_at'),
      createdAt: requiredText(row, 'created_at'),
    }
  }

  deleteByTokenHash(tokenHash: string): void {
    this.db.run('DELETE FROM password_reset_tokens WHERE token_hash = ?', [tokenHash])
  }

  deleteByAccountId(accountId: string): void {
    this.db.run('DELETE FROM password_reset_tokens WHERE account_id = ?', [accountId])
  }

  deleteExpired(nowIso: string): void {
    this.db.run('DELETE FROM password_reset_tokens WHERE expires_at <= ?', [nowIso])
  }
}

const SELECT_ACCOUNT = `
  SELECT id, username, username_key, email, email_key, email_verified, password_hash, created_at,
         is_guest, last_active_at, expires_at
  FROM accounts
`

function mapAccount(row: SqlRow | undefined): AccountRecord | null {
  if (!row) return null
  return {
    id: requiredText(row, 'id'),
    username: requiredText(row, 'username'),
    usernameKey: requiredText(row, 'username_key'),
    email: requiredText(row, 'email'),
    emailKey: optionalText(row, 'email_key'),
    emailVerified: requiredInteger(row, 'email_verified') === 1,
    passwordHash: requiredText(row, 'password_hash'),
    createdAt: requiredText(row, 'created_at'),
    isGuest: requiredInteger(row, 'is_guest') === 1,
    lastActiveAt: optionalText(row, 'last_active_at'),
    expiresAt: optionalText(row, 'expires_at'),
  }
}
