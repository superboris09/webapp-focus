export function imageFileKind(bytes: Uint8Array): { extension: 'jpg' | 'png' | 'gif' | 'webp'; mimeType: string } | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { extension: 'jpg', mimeType: 'image/jpeg' }
  }

  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return { extension: 'png', mimeType: 'image/png' }
  }

  if (bytes.length >= 6 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) {
    return { extension: 'gif', mimeType: 'image/gif' }
  }

  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { extension: 'webp', mimeType: 'image/webp' }
  }

  return null
}

export function storageNameFor(bytes: Uint8Array, extension: string): string {
  let high = 2166136261
  let low = 2166136261 ^ bytes.length

  for (let index = 0; index < bytes.length; index += 1) {
    high ^= bytes[index]!
    high = Math.imul(high, 16777619)
    low ^= bytes[bytes.length - 1 - index]!
    low = Math.imul(low, 16777619)
  }

  const fingerprint = `${(high >>> 0).toString(16).padStart(8, '0')}${(low >>> 0).toString(16).padStart(8, '0')}`
  return `${fingerprint}.${extension}`
}
