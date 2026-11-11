/** Where login and signup send the student. Invalid `next` values fall back to the timer. */
export const DEFAULT_NEXT_PATH = '/timer'

/**
 * Accept only a same-origin path that starts with a single `/`.
 * Reject protocol-relative `//`, backslashes, and anything with a scheme.
 */
export function safeNextPath(value: string | null | undefined): string {
  if (typeof value !== 'string') return DEFAULT_NEXT_PATH
  const trimmed = value.trim()
  if (!isSameOriginPath(trimmed)) return DEFAULT_NEXT_PATH
  return trimmed
}

/** Preserve a valid `next` on links between login and signup. Drop anything else. */
export function returnQuery(value: string | null | undefined): string {
  if (typeof value !== 'string') return ''
  const trimmed = value.trim()
  if (trimmed.length === 0 || !isSameOriginPath(trimmed)) return ''
  return `?next=${encodeURIComponent(trimmed)}`
}

function isSameOriginPath(value: string): boolean {
  if (!value.startsWith('/')) return false
  if (value.startsWith('//')) return false
  if (value.includes('\\')) return false
  if (value.includes('://')) return false
  if (/[\u0000-\u001F\u007F]/.test(value)) return false
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(value)) return false

  let decoded = value
  try {
    decoded = decodeURIComponent(value)
  } catch {
    return false
  }
  if (decoded === value) return true
  if (!decoded.startsWith('/') || decoded.startsWith('//')) return false
  if (decoded.includes('\\') || decoded.includes('://')) return false
  if (/[\u0000-\u001F\u007F]/.test(decoded)) return false
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(decoded)) return false
  return true
}
