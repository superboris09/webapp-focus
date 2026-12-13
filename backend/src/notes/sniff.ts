import { allowsOleMagic, allowsZipMagic, type Extension } from './domain.js'

const OLE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

/**
 * Extension allowlist plus sniffed bytes. The client MIME type is ignored.
 * Zip magic is accepted only for Office, OpenDocument, and iWork extensions.
 */
export function magicMatches(ext: Extension, header: Buffer): boolean {
  switch (ext) {
    case 'pdf':
      return isPdf(header)
    case 'png':
      return header.length >= PNG.length && header.subarray(0, PNG.length).equals(PNG)
    case 'jpg':
    case 'jpeg':
      return isJpeg(header)
    case 'gif':
      return isGif(header)
    case 'webp':
      return isWebp(header)
    case 'avif':
      return isAvif(header)
    case 'svg':
      return isSvg(header)
    case 'txt':
    case 'md':
      return isPlainText(header)
    case 'docx':
    case 'xlsx':
    case 'pptx':
    case 'odt':
    case 'ods':
    case 'odp':
    case 'pages':
    case 'numbers':
    case 'key':
      return allowsZipMagic(ext) && isZip(header)
    case 'doc':
    case 'xls':
    case 'ppt':
      return (allowsOleMagic(ext) && isOle(header)) || (allowsZipMagic(ext) && isZip(header))
    default:
      return false
  }
}

export function isPdf(header: Buffer): boolean {
  return header.length >= 5 && header.subarray(0, 5).toString('ascii') === '%PDF-'
}

export function isJpeg(header: Buffer): boolean {
  return header.length >= 3 && header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff
}

export function isZip(header: Buffer): boolean {
  if (header.length < 4 || header[0] !== 0x50 || header[1] !== 0x4b) return false
  return (
    (header[2] === 0x03 && header[3] === 0x04) ||
    (header[2] === 0x05 && header[3] === 0x06) ||
    (header[2] === 0x07 && header[3] === 0x08)
  )
}

export function isOle(header: Buffer): boolean {
  return header.length >= OLE.length && header.subarray(0, OLE.length).equals(OLE)
}

function isGif(header: Buffer): boolean {
  if (header.length < 6) return false
  const sig = header.subarray(0, 6).toString('ascii')
  return sig === 'GIF87a' || sig === 'GIF89a'
}

function isWebp(header: Buffer): boolean {
  return (
    header.length >= 12 &&
    header.subarray(0, 4).toString('ascii') === 'RIFF' &&
    header.subarray(8, 12).toString('ascii') === 'WEBP'
  )
}

function isAvif(header: Buffer): boolean {
  if (header.length < 12 || header.subarray(4, 8).toString('ascii') !== 'ftyp') return false
  const boxSize = header.readUInt32BE(0)
  const end = boxSize >= 16 ? Math.min(header.length, boxSize) : Math.min(header.length, 64)
  const brands = new Set<string>()
  brands.add(header.subarray(8, 12).toString('ascii'))
  for (let offset = 16; offset + 4 <= end; offset += 4) {
    brands.add(header.subarray(offset, offset + 4).toString('ascii'))
  }
  return brands.has('avif') || brands.has('avis')
}

function isSvg(header: Buffer): boolean {
  if (looksBinary(header)) return false
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(header.subarray(0, Math.min(header.length, 4096)))
  } catch {
    return false
  }
  const head = text.replace(/^\uFEFF/, '').slice(0, 2000)
  const stripped = head
    .replace(/^\s*/, '')
    .replace(/^<\?xml[\s\S]*?\?>/i, '')
    .replace(/^(?:<!--[\s\S]*?-->\s*)+/, '')
    .replace(/^<!DOCTYPE[\s\S]*?>/i, '')
    .replace(/^\s*/, '')
  return /^<svg([\s>/]|$)/i.test(stripped)
}

function isPlainText(header: Buffer): boolean {
  if (looksBinary(header) || header.includes(0)) return false
  const sample = header.subarray(0, Math.min(header.length, 8192))
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(sample)
  } catch {
    return false
  }
  for (const byte of sample) {
    if (byte === 9 || byte === 10 || byte === 13) continue
    if (byte < 32) return false
  }
  return true
}

function looksBinary(header: Buffer): boolean {
  return isPdf(header) || isJpeg(header) || isZip(header) || isOle(header) || isGif(header) || isWebp(header) || isPng(header) || isExe(header)
}

function isPng(header: Buffer): boolean {
  return header.length >= PNG.length && header.subarray(0, PNG.length).equals(PNG)
}

function isExe(header: Buffer): boolean {
  return header.length >= 2 && header[0] === 0x4d && header[1] === 0x5a
}
