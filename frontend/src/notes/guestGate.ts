/**
 * Guests may look at the Notes page. Their library is not stored on the
 * server: every notes write returns 401, and this client does not send those
 * writes. Share links that already exist stay public and do not need a cookie.
 */

import { t } from '../i18n/translate'

export const NOTES_RETURN_PATH = '/notes'
export const NOTES_LOGIN_HREF = '/login?next=/notes'
export const NOTES_SIGNUP_HREF = '/signup?next=/notes'

export const GUEST_SIGN_IN_COPY = 'Sign in to upload notes and keep them on your account.'

export function guestSignInCopy(): string {
  return t('notes.guestSignIn')
}

export type NotesPrincipal = 'unknown' | 'guest' | 'student'

export function writesRequireSignIn(principal: NotesPrincipal): boolean {
  return principal !== 'student'
}
