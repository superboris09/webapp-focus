/** Same-origin path only. Invalid values fall back to the timer, matching the account forms. */
export const DEFAULT_NEXT_PATH = '/timer'

export function safeNextPath(value: string | null | undefined): string {
  if (typeof value !== 'string') return DEFAULT_NEXT_PATH
  const trimmed = value.trim()
  if (!isSameOriginPath(trimmed)) return DEFAULT_NEXT_PATH
  return trimmed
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
