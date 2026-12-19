import { describe, expect, it } from 'vitest'
import { DOCUMENT_CSP, DOCUMENT_SECURITY_HEADERS } from './securityHeaders'

describe('document security headers', () => {
  it('allows the page, local images, and canvas workers without framing the site', () => {
    expect(DOCUMENT_CSP).toContain("default-src 'self'")
    expect(DOCUMENT_CSP).toContain("img-src 'self' blob: data:")
    expect(DOCUMENT_CSP).toContain("worker-src 'self' blob:")
    expect(DOCUMENT_CSP).toContain("'wasm-unsafe-eval'")
    expect(DOCUMENT_CSP).not.toContain("'unsafe-eval'")
    expect(DOCUMENT_CSP).toContain("style-src 'self' 'unsafe-inline'")
    expect(DOCUMENT_CSP).toContain("frame-ancestors 'none'")
    expect(DOCUMENT_CSP).not.toContain('http://')
    expect(DOCUMENT_SECURITY_HEADERS['X-Content-Type-Options']).toBe('nosniff')
    expect(DOCUMENT_SECURITY_HEADERS['X-Frame-Options']).toBe('DENY')
    expect(DOCUMENT_SECURITY_HEADERS['Referrer-Policy']).toBe('strict-origin-when-cross-origin')
    expect(DOCUMENT_SECURITY_HEADERS['Content-Security-Policy']).toBe(DOCUMENT_CSP)
  })
})
