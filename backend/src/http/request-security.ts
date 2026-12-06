import type { IncomingMessage } from 'node:http'

/**
 * Whether the browser is on HTTPS, so the session cookie can be marked Secure.
 * Local HTTP has no Secure flag, or the browser would drop the cookie.
 * `X-Forwarded-Proto` is ignored unless `TRUST_PROXY` is at least 1.
 * The rightmost value is the one the trusted proxy added. A spoofed value
 * further to the left is not used.
 */
export function requestIsSecure(req: IncomingMessage, trustProxyHops: number): boolean {
  return connectionIsSecure({
    forwardedProto: req.headers['x-forwarded-proto'],
    socketEncrypted: socketEncrypted(req),
    trustProxyHops,
  })
}

export function connectionIsSecure(input: {
  forwardedProto: string | string[] | undefined
  socketEncrypted: boolean
  trustProxyHops: number
}): boolean {
  const hops = input.trustProxyHops
  if (Number.isInteger(hops) && hops > 0) {
    const forwarded = protoList(input.forwardedProto)
    const addedByProxy = forwarded.length > 0 ? forwarded[forwarded.length - 1] : null
    if (addedByProxy === 'https') return true
    if (addedByProxy === 'http') return false
  }
  return input.socketEncrypted
}

function socketEncrypted(req: IncomingMessage): boolean {
  const socket = req.socket as { encrypted?: boolean }
  return socket.encrypted === true
}

function protoList(value: string | string[] | undefined): string[] {
  if (value === undefined) return []
  const raw = Array.isArray(value) ? value.join(',') : value
  return raw
    .split(',')
    .map((part) => part.trim().toLowerCase())
    .filter((part) => part.length > 0)
}
