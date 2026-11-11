/**
 * Guest behaviour for Notes, isolated so the open §9 decision can change
 * in one place.
 *
 * Current proposal: `/notes` is public. Guests see the layout, an empty
 * library, and an empty chart. Uploads, topics, delete, progress, study
 * heartbeats, and share-link creation ask the student to sign in. There is
 * no localStorage guest library.
 */

export const NOTES_RETURN_PATH = '/notes'
export const NOTES_LOGIN_HREF = '/login?next=/notes'
export const NOTES_SIGNUP_HREF = '/signup?next=/notes'

export const GUEST_SIGN_IN_COPY = 'Sign in to upload notes and keep them on your account.'

export type NotesPrincipal = 'unknown' | 'guest' | 'student'

export function writesRequireSignIn(principal: NotesPrincipal): boolean {
  return principal !== 'student'
}
