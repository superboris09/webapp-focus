/**
 * Identity.
 *
 * Owns student accounts: who can sign up and sign in, and the student
 * boundary every later read and write must keep. Does not own week commands.
 *
 * Accounts and login sessions are stored through repositories. The process
 * default is SQLite. Passwords are scrypt hashes. The session is an httpOnly,
 * SameSite=Lax cookie. It is Secure on HTTPS. The raw token is not stored; the repository keeps its
 * SHA-256 hash. Failed sign-ins and sign-up attempts are counted in SQLite
 * so a restart does not clear a lockout.
 */

export { IdentityError, createIdentity, malformedAccountRequest } from './accounts.js'
export type { AuthClient, AuthResult, IdentityOptions, IdentityService, StudentView } from './accounts.js'
export { GUEST_CLEANUP_MS, GUEST_IDLE_MS, GUEST_TTL_MS } from './guest.js'
export { MemoryAccountRepository, MemorySessionRepository } from './memory-repository.js'
export type {
  AccountRecord,
  AccountRepository,
  PasswordResetRecord,
  PasswordResetRepository,
  SessionRecord,
  SessionRepository,
} from './repository.js'
export { createOAuth } from './oauth.js'
export type { OAuthService, PendingSocialView } from './oauth.js'
export { readOAuthConfig, oauthProviderStatus } from './oauth-config.js'
export type { OAuthRuntimeConfig } from './oauth-config.js'
export { createMailer, passwordResetEmail, readMailConfig } from './mail.js'
export type { Mailer, MailHttp, MailRuntimeConfig, PasswordResetMail } from './mail.js'
export {
  FORGOT_PASSWORD_OK,
  RESET_EXPIRES_MINUTES,
  RESET_LINK_INVALID,
  RESET_TOKEN_TTL_MS,
  createPasswordReset,
} from './password-reset.js'
export type { PasswordResetService } from './password-reset.js'
export {
  SqliteOAuthPendingRepository,
  SqliteOAuthStateRepository,
  SqliteSocialIdentityRepository,
} from './oauth-sqlite-repository.js'
