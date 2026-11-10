/**
 * Identity.
 *
 * Owns student accounts: who can sign up and sign in, and the student
 * boundary every later read and write must keep. Does not own week commands.
 *
 * Accounts and sessions are in memory for this process. Passwords are scrypt
 * hashes. The session is an httpOnly, SameSite=Lax cookie.
 */

import {
  clearSessionCookie,
  currentStudent,
  login,
  logout,
  malformedAccountRequest,
  requireStudent,
  signup,
} from './accounts.js'

export { IdentityError, malformedAccountRequest } from './accounts.js'
export type { AuthResult, StudentView } from './accounts.js'

export const identity = {
  name: 'identity',
  implemented: true,
  signup,
  login,
  logout,
  currentStudent,
  requireStudent,
  clearSessionCookie,
  malformedAccountRequest,
} as const
