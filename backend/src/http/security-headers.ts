/**
 * Headers on every API response. The HTML page sets its own policy in the
 * Vite server; this policy only covers JSON and file responses.
 */

export const API_SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'Content-Security-Policy': "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
}

export function applySecurityHeaders(setHeader: (name: string, value: string) => void): void {
  for (const [name, value] of Object.entries(API_SECURITY_HEADERS)) setHeader(name, value)
}
