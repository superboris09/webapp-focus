/**
 * Defaults for sign-in and sign-up limits. Change the numbers here only.
 * A window is fixed: it starts at the first attempt and does not slide
 * when a later attempt is turned away.
 */

export type AuthLimitRule = {
  /** How many attempts are allowed in one window. The next one is turned away. */
  limit: number
  windowMs: number
}

export type AuthLimitSettings = {
  /** Wrong password for one username from one client address. */
  loginAccountIp: AuthLimitRule
  /** Wrong password for one username, counted across every address. */
  loginAccount: AuthLimitRule
  /** Wrong password from one address, any username. Looser than the per-username caps. */
  loginIp: AuthLimitRule
  /** Sign-up attempts from one address, including a body that fails the field checks. */
  signupIp: AuthLimitRule
  /**
   * OAuth start, callback, pending, and complete from one address.
   * Caps oauth_states growth, username probes on complete, and scrypt work.
   */
  oauthIp: AuthLimitRule
  /** Guest session creation from one address. Same window as sign-up. */
  guestIp: AuthLimitRule
  /** Forgot-password requests from one address. */
  forgotPasswordIp: AuthLimitRule
  /** Forgot-password requests for one email, counted across every address. */
  forgotPasswordEmail: AuthLimitRule
  /** Reset-password attempts from one address. */
  resetPasswordIp: AuthLimitRule
  /** Most rows kept in `auth_rate_limits`. Expired rows are removed first. */
  maxBuckets: number
}

export const AUTH_LIMITS: AuthLimitSettings = {
  loginAccountIp: { limit: 10, windowMs: 15 * 60 * 1000 },
  loginAccount: { limit: 30, windowMs: 15 * 60 * 1000 },
  loginIp: { limit: 50, windowMs: 15 * 60 * 1000 },
  signupIp: { limit: 20, windowMs: 60 * 60 * 1000 },
  oauthIp: { limit: 40, windowMs: 15 * 60 * 1000 },
  guestIp: { limit: 20, windowMs: 60 * 60 * 1000 },
  forgotPasswordIp: { limit: 10, windowMs: 60 * 60 * 1000 },
  forgotPasswordEmail: { limit: 5, windowMs: 60 * 60 * 1000 },
  resetPasswordIp: { limit: 20, windowMs: 15 * 60 * 1000 },
  maxBuckets: 10_000,
}

/** Same sentence the login and sign-up pages show. It does not name the account. */
export function rateLimitMessage(retryAfterSeconds: number): string {
  const minutes = Math.max(1, Math.ceil(retryAfterSeconds / 60))
  const unit = minutes === 1 ? 'minute' : 'minutes'
  return `Too many attempts. Please try again in ${minutes} ${unit}.`
}
