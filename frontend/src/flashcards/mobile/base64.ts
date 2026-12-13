const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

export function encodeBase64(bytes: Uint8Array): string {
  let output = ''

  for (let index = 0; index < bytes.length; index += 3) {
    const first = bytes[index] ?? 0
    const second = index + 1 < bytes.length ? bytes[index + 1]! : 0
    const third = index + 2 < bytes.length ? bytes[index + 2]! : 0
    const value = (first << 16) | (second << 8) | third
    output += ALPHABET[(value >> 18) & 63]
    output += ALPHABET[(value >> 12) & 63]
    output += index + 1 < bytes.length ? ALPHABET[(value >> 6) & 63] : '='
    output += index + 2 < bytes.length ? ALPHABET[value & 63] : '='
  }

  return output
}

export function decodeBase64(value: string): Uint8Array | null {
  if (value.length % 4 !== 0 || /[^A-Za-z0-9+/=]/.test(value)) {
    return null
  }

  const cleaned = value.replace(/=+$/, '')
  const bytes: number[] = []

  for (let index = 0; index < cleaned.length; index += 4) {
    const a = ALPHABET.indexOf(cleaned[index] ?? '')
    const b = ALPHABET.indexOf(cleaned[index + 1] ?? '')
    const c = ALPHABET.indexOf(cleaned[index + 2] ?? '')
    const d = ALPHABET.indexOf(cleaned[index + 3] ?? '')
    if (a < 0 || b < 0) {
      return null
    }
    bytes.push((a << 2) | (b >> 4))
    if (cleaned[index + 2] !== undefined) {
      if (c < 0) return null
      bytes.push(((b & 15) << 4) | (c >> 2))
    }
    if (cleaned[index + 3] !== undefined) {
      if (d < 0) return null
      bytes.push(((c & 3) << 6) | d)
    }
  }

  return new Uint8Array(bytes)
}
