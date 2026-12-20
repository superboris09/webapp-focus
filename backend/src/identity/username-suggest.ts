import { USERNAME_MAX, USERNAME_MIN } from './fields.js'

const USERNAME_CHARS = /[^A-Za-z0-9_-]+/g

/** A username the first-time social form can offer. The student can still edit it. */
export function suggestUsername(displayName: string | null, email: string | null): string {
  const fromName = slug(displayName)
  if (fromName) return fromName
  const local = email?.split('@')[0] ?? ''
  const fromEmail = slug(local)
  if (fromEmail) return fromEmail
  return 'student'
}

export function usernameCandidate(base: string, attempt: number): string {
  const stem = (slug(base) ?? 'student').slice(0, USERNAME_MAX)
  if (attempt <= 0) return pad(stem)
  const suffix = String(attempt + 1)
  const room = Math.max(USERNAME_MIN, USERNAME_MAX - suffix.length)
  return pad(`${stem.slice(0, room)}${suffix}`)
}

function slug(value: string | null): string | null {
  if (!value) return null
  const cleaned = value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(USERNAME_CHARS, '_')
    .replace(/_+/g, '_')
    .replace(/^[_-]+|[_-]+$/g, '')
  if (cleaned.length < USERNAME_MIN) return null
  return cleaned.slice(0, USERNAME_MAX)
}

function pad(value: string): string {
  if (value.length >= USERNAME_MIN) return value.slice(0, USERNAME_MAX)
  return `${value}${'x'.repeat(USERNAME_MIN - value.length)}`.slice(0, USERNAME_MAX)
}
