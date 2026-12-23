export type AccountRecord = {
  id: string
  username: string
  usernameKey: string
  email: string
  /** Lowercased address when this account claimed it. Null when the email was not verified. */
  emailKey: string | null
  emailVerified: boolean
  passwordHash: string
  createdAt: string
}

export type SessionRecord = {
  tokenHash: string
  accountId: string
  expiresAt: string
  createdAt: string
}

export interface AccountRepository {
  transaction<T>(fn: () => T): T
  insert(account: AccountRecord): void
  findById(id: string): AccountRecord | null
  findByEmailKey(emailKey: string): AccountRecord | null
  findByUsernameKey(usernameKey: string): AccountRecord | null
}

export interface SessionRepository {
  transaction<T>(fn: () => T): T
  insert(session: SessionRecord): void
  findByTokenHash(tokenHash: string): SessionRecord | null
  deleteByTokenHash(tokenHash: string): void
}
