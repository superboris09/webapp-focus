import type { IncomingMessage } from 'node:http'

/**
 * The client address used for rate limits.
 * `X-Forwarded-For` is ignored unless `TRUST_PROXY` names how many proxies
 * sit in front of this process. The count is the hops we trust, starting
 * from the socket. The address just beyond those hops is the client.
 * A spoofed value further to the left is not used.
 */

const MAX_TRUSTED_HOPS = 32

export function readTrustProxyHops(env: NodeJS.ProcessEnv): number {
  const raw = env.TRUST_PROXY
  if (raw === undefined) return 0
  const value = raw.trim().toLowerCase()
  if (value === '' || value === '0' || value === 'false' || value === 'no' || value === 'off') return 0
  if (value === 'true' || value === 'yes' || value === 'on') return 1
  if (/^[1-9]\d*$/.test(value)) {
    const hops = Number(value)
    if (hops > MAX_TRUSTED_HOPS) {
      throw new Error(`TRUST_PROXY=${raw.trim()} is too large. Use 0 to ignore X-Forwarded-For.`)
    }
    return hops
  }
  throw new Error(
    `TRUST_PROXY=${raw.trim()} is not a number of trusted proxies. Use 0 to ignore X-Forwarded-For.`,
  )
}

export function clientAddress(
  req: IncomingMessage,
  trustProxyHops: number,
): string {
  return clientAddressFrom({
    remoteAddress: req.socket.remoteAddress,
    forwardedFor: req.headers['x-forwarded-for'],
    trustProxyHops,
  })
}

export function clientAddressFrom(input: {
  remoteAddress: string | undefined
  forwardedFor: string | string[] | undefined
  trustProxyHops: number
}): string {
  const peer = canonicalIp(input.remoteAddress ?? '') ?? 'unknown'
  const hops = input.trustProxyHops
  if (!Number.isInteger(hops) || hops <= 0) return peer
  const forwarded = forwardedList(input.forwardedFor)
  if (forwarded.length === 0) return peer
  const fromClosest = [peer, ...forwarded.reverse()]
  const index = Math.min(hops, fromClosest.length - 1)
  if (index <= 0) return peer
  const selected = fromClosest[index]
  if (selected === undefined) return peer
  return canonicalIp(selected) ?? peer
}

/**
 * One spelling for an address, or null when the text is not an IP.
 * IPv4-mapped IPv6 (`::ffff:127.0.0.1` and `::ffff:7f00:1`) becomes IPv4.
 */
export function canonicalIp(value: string): string | null {
  let text = value.trim().toLowerCase()
  if (text.startsWith('[') && text.endsWith(']')) text = text.slice(1, -1).trim()
  const zone = text.indexOf('%')
  if (zone !== -1) text = text.slice(0, zone)
  if (text.length === 0 || text.length > 128) return null
  const dotted = canonicalIpv4(text)
  if (dotted) return dotted
  if (!text.includes(':')) return null
  const groups = expandIpv6(text)
  if (!groups) return null
  if (
    groups[0] === 0 &&
    groups[1] === 0 &&
    groups[2] === 0 &&
    groups[3] === 0 &&
    groups[4] === 0 &&
    groups[5] === 0xffff
  ) {
    const hi = groups[6] ?? 0
    const lo = groups[7] ?? 0
    return `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`
  }
  return compressIpv6(groups)
}

function forwardedList(value: string | string[] | undefined): string[] {
  if (value === undefined) return []
  const raw = Array.isArray(value) ? value.join(',') : value
  return raw
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
}

function canonicalIpv4(value: string): string | null {
  const parts = value.split('.')
  if (parts.length !== 4) return null
  const numbers: number[] = []
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null
    const number = Number(part)
    if (number > 255) return null
    numbers.push(number)
  }
  return numbers.join('.')
}

function expandIpv6(value: string): number[] | null {
  let text = value
  const v4 = text.match(/^(.*:)(\d{1,3}(?:\.\d{1,3}){3})$/)
  if (v4) {
    const dotted = canonicalIpv4(v4[2] ?? '')
    if (!dotted || v4[1] === undefined) return null
    const [a, b, c, d] = dotted.split('.').map(Number)
    const left = ((a ?? 0) << 8) | (b ?? 0)
    const right = ((c ?? 0) << 8) | (d ?? 0)
    text = `${v4[1]}${left.toString(16)}:${right.toString(16)}`
  }

  const halves = text.split('::')
  if (halves.length > 2) return null
  const left = splitGroups(halves[0] ?? '')
  if (left === null) return null
  if (halves.length === 1) {
    if (left.length !== 8) return null
    return left
  }
  const right = splitGroups(halves[1] ?? '')
  if (right === null) return null
  const missing = 8 - left.length - right.length
  if (missing < 1) return null
  return [...left, ...Array<number>(missing).fill(0), ...right]
}

function splitGroups(value: string): number[] | null {
  if (value.length === 0) return []
  const parts = value.split(':')
  const groups: number[] = []
  for (const part of parts) {
    if (!/^[0-9a-f]{1,4}$/.test(part)) return null
    groups.push(Number.parseInt(part, 16))
  }
  return groups
}

function compressIpv6(groups: readonly number[]): string {
  let bestStart = -1
  let bestLength = 0
  let index = 0
  while (index < groups.length) {
    if (groups[index] !== 0) {
      index += 1
      continue
    }
    let end = index
    while (end < groups.length && groups[end] === 0) end += 1
    const length = end - index
    if (length > bestLength) {
      bestStart = index
      bestLength = length
    }
    index = end
  }

  const hex = groups.map((group) => group.toString(16))
  if (bestLength < 2) return hex.join(':')
  const left = hex.slice(0, bestStart).join(':')
  const right = hex.slice(bestStart + bestLength).join(':')
  return `${left}::${right}`
}
