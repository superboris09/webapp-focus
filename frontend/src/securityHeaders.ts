/**
 * Document policy for the Vite dev server, `vite preview`, and the meta tag
 * injected into the page. WebGL shaders are compiled by the canvas, not as
 * scripts. Same-origin images, blob workers (PDF.js), and DOMPurify HTML stay
 * allowed. Inline scripts and styles stay allowed so the Vite dev preamble
 * and injected CSS keep working.
 */
const DOCUMENT_CSP_RULES = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "form-action 'self'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "font-src 'self' data:",
  "connect-src 'self' ws: wss:",
  "worker-src 'self' blob:",
  "child-src 'self' blob:",
  "media-src 'self' blob:",
]

/** Meta tags ignore frame-ancestors, so that rule lives on the HTTP header only. */
export const DOCUMENT_CSP_META = DOCUMENT_CSP_RULES.join('; ')

export const DOCUMENT_CSP = [...DOCUMENT_CSP_RULES, "frame-ancestors 'none'"].join('; ')

export const DOCUMENT_SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'Content-Security-Policy': DOCUMENT_CSP,
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
}
