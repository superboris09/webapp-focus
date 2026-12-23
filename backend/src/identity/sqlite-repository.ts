import { optionalText, requiredInteger, requiredText } from '../storage/rows.js'
import type { SqlDatabase, SqlRow } from '../storage/sql.js'
import type { AccountRecord, AccountRepository, SessionRecord, SessionRepository } from './repository.js'

export class SqliteAccountRepository implements AccountRepository {
  constructor(private readonly db: SqlDatabase) {}

  transaction<T>(fn: () => T): T {
    return this.db.transaction(fn)
  }

  insert(account: AccountRecord): void {
    this.db.run(
      `INSERT INTO accounts (
         id, username, username_key, email, email_key, email_verified, password_hash, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        account.id,
        account.username,
        account.usernameKey,
        account.email,
        account.emailKey,
        account.emailVerified ? 1 : 0,
        account.passwordHash,
        account.createdAt,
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
}

const SELECT_ACCOUNT = `
  SELECT id, username, username_key, email, email_key, email_verified, password_hash, created_at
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
  }
}
