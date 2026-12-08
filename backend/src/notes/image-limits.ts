/**
 * Caps for any image this process decodes.
 * The byte cap is checked before the file is kept. Width, height, and pixel
 * count are read from the header and rejected before a bitmap is allocated.
 * SVG is not decoded as a picture, so it is not covered here.
 */

export const MAX_IMAGE_BYTES = 12 * 1024 * 1024
export const MAX_IMAGE_EDGE = 10_000
export const MAX_IMAGE_PIXELS = 50_000_000

export const IMAGE_TOO_LARGE = 'This image is too large to open. Try a smaller one.'

const DECODED = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif'])

export class ImageLimitError extends Error {
  constructor(message = IMAGE_TOO_LARGE) {
    super(message)
    this.name = 'ImageLimitError'
  }
}

export function isDecodedImage(ext: string): boolean {
  return DECODED.has(ext)
}

export type ImageBounds = { width: number; height: number }

/**
 * True when this image may be decoded.
 * `bytes` is the file, or a prefix long enough to hold the size header.
 * A size that cannot be read is refused: decoding it would be a guess.
 */
export function imageIsAllowed(ext: string, bytes: Buffer, fileBytes = bytes.length): boolean {
  if (!isDecodedImage(ext)) return true
  if (!Number.isFinite(fileBytes) || fileBytes < 1 || fileBytes > MAX_IMAGE_BYTES) return false
  const bounds = readBounds(ext, bytes)
  if (!bounds) return false
  return boundsAreAllowed(bounds.width, bounds.height)
}

export function assertImageAllowed(ext: string, bytes: Buffer, fileBytes = bytes.length): void {
  if (!imageIsAllowed(ext, bytes, fileBytes)) throw new ImageLimitError()
}

export function boundsAreAllowed(width: number, height: number): boolean {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height)) return false
  if (width < 1 || height < 1) return false
  if (width > MAX_IMAGE_EDGE || height > MAX_IMAGE_EDGE) return false
  return width * height <= MAX_IMAGE_PIXELS
}

/** Uncompressed PNG scanlines, including the filter byte on each row. */
export function pngRawByteLimit(width: number, height: number, bytesPerPixel: number): number {
  if (!boundsAreAllowed(width, height)) throw new ImageLimitError()
  if (!Number.isSafeInteger(bytesPerPixel) || bytesPerPixel < 1 || bytesPerPixel > 8) {
    throw new ImageLimitError()
  }
  return height * (1 + width * bytesPerPixel)
}

function readBounds(ext: string, bytes: Buffer): ImageBounds | null {
  if (ext === 'png') return pngBounds(bytes)
  if (ext === 'jpg' || ext === 'jpeg') return jpegBounds(bytes)
  if (ext === 'gif') return gifBounds(bytes)
  if (ext === 'webp') return webpBounds(bytes)
  if (ext === 'avif') return avifBounds(bytes)
  return null
}

function pngBounds(bytes: Buffer): ImageBounds | null {
  if (bytes.length < 24) return null
  if (bytes.toString('ascii', 12, 16) !== 'IHDR') return null
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) }
}

function gifBounds(bytes: Buffer): ImageBounds | null {
  if (bytes.length < 10) return null
  const sig = bytes.toString('ascii', 0, 6)
  if (sig !== 'GIF87a' && sig !== 'GIF89a') return null
  return { width: bytes.readUInt16LE(6), height: bytes.readUInt16LE(8) }
}

function jpegBounds(bytes: Buffer): ImageBounds | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null
  let offset = 2
  while (offset + 3 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset += 1
      continue
    }
    while (offset < bytes.length && bytes[offset] === 0xff) offset += 1
    if (offset >= bytes.length) return null
    const marker = bytes[offset] ?? 0
    offset += 1
    if (marker === 0xd8 || marker === 0xd9) continue
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue
    if (offset + 1 >= bytes.length) return null
    const length = bytes.readUInt16BE(offset)
    if (length < 2 || offset + length > bytes.length) return null
    if (isSof(marker)) {
      if (length < 7 || offset + 7 >= bytes.length) return null
      return { height: bytes.readUInt16BE(offset + 3), width: bytes.readUInt16BE(offset + 5) }
    }
    offset += length
  }
  return null
}

function isSof(marker: number): boolean {
  return (
    marker === 0xc0 ||
    marker === 0xc1 ||
    marker === 0xc2 ||
    marker === 0xc3 ||
    marker === 0xc5 ||
    marker === 0xc6 ||
    marker === 0xc7 ||
    marker === 0xc9 ||
    marker === 0xca ||
    marker === 0xcb ||
    marker === 0xcd ||
    marker === 0xce ||
    marker === 0xcf
  )
}

function webpBounds(bytes: Buffer): ImageBounds | null {
  if (bytes.length < 30) return null
  if (bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WEBP') return null
  const chunk = bytes.toString('ascii', 12, 16)
  if (chunk === 'VP8X' && bytes.length >= 30) {
    const width = 1 + bytes[24]! + (bytes[25]! << 8) + (bytes[26]! << 16)
    const height = 1 + bytes[27]! + (bytes[28]! << 8) + (bytes[29]! << 16)
    return { width, height }
  }
  if (chunk === 'VP8 ' && bytes.length >= 30) {
    // Bytes 20–22 are the VP8 frame tag. The 9d 01 2a start code begins at byte 23.
    const start = 23
    if (bytes[start] !== 0x9d || bytes[start + 1] !== 0x01 || bytes[start + 2] !== 0x2a) return null
    const width = bytes.readUInt16LE(start + 3) & 0x3fff
    const height = bytes.readUInt16LE(start + 5) & 0x3fff
    return { width, height }
  }
  if (chunk === 'VP8L' && bytes.length >= 25 && bytes[20] === 0x2f) {
    const bits = bytes.readUInt32LE(21)
    const width = (bits & 0x3fff) + 1
    const height = ((bits >> 14) & 0x3fff) + 1
    return { width, height }
  }
  return null
}

function avifBounds(bytes: Buffer): ImageBounds | null {
  const token = Buffer.from('ispe')
  let offset = 0
  let found: ImageBounds | null = null
  while (offset < bytes.length) {
    const at = bytes.indexOf(token, offset)
    if (at < 4 || at + 16 > bytes.length) break
    const boxSize = bytes.readUInt32BE(at - 4)
    const version = bytes[at + 4] ?? 1
    if (boxSize >= 20 && boxSize <= 64 && version === 0) {
      const width = bytes.readUInt32BE(at + 8)
      const height = bytes.readUInt32BE(at + 12)
      if (width > 0 && height > 0 && (!found || width * height > found.width * found.height)) {
        found = { width, height }
      }
    }
    offset = at + 4
  }
  return found
}
