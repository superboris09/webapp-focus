import { inflateRawSync } from 'node:zlib'

import { MAX_FILE_BYTES } from './domain.js'

const EOCD = 0x06054b50
const CENTRAL = 0x02014b50
const LOCAL = 0x04034b50
const MAX_RATIO = 100

/**
 * Read a few named entries from a zip package.
 * Entry names are never joined onto a filesystem path, so a zip-slip name cannot escape.
 */
export function readZipEntries(archive: Buffer, names: readonly string[]): Map<string, Buffer> {
  const found = new Map<string, Buffer>()
  const eocd = findEocd(archive)
  if (eocd === null) return found
  const count = archive.readUInt16LE(eocd + 10)
  const size = archive.readUInt32LE(eocd + 12)
  const offset = archive.readUInt32LE(eocd + 16)
  if (offset > archive.length || size > archive.length - offset) return found

  const wanted = new Map<string, string>()
  for (const name of names) wanted.set(name.toLowerCase(), name)

  let cursor = offset
  const end = offset + size
  for (let index = 0; index < count && cursor + 46 <= end; index += 1) {
    if (archive.readUInt32LE(cursor) !== CENTRAL) break
    const flags = archive.readUInt16LE(cursor + 8)
    const method = archive.readUInt16LE(cursor + 10)
    const compressedSize = archive.readUInt32LE(cursor + 20)
    const uncompressedSize = archive.readUInt32LE(cursor + 24)
    const nameLength = archive.readUInt16LE(cursor + 28)
    const extraLength = archive.readUInt16LE(cursor + 30)
    const commentLength = archive.readUInt16LE(cursor + 32)
    const localOffset = archive.readUInt32LE(cursor + 42)
    const nameStart = cursor + 46
    if (nameStart + nameLength > archive.length) break
    const name = archive.toString('utf8', nameStart, nameStart + nameLength)
    cursor = nameStart + nameLength + extraLength + commentLength
    const canonical = wanted.get(name.toLowerCase())
    if (!canonical || found.has(canonical)) continue
    if (!isSafeZipName(name) || (flags & 0x1) !== 0) continue
    const data = readLocal(archive, localOffset, method, compressedSize, uncompressedSize)
    if (data) found.set(canonical, data)
  }
  return found
}

export function isSafeZipName(name: string): boolean {
  if (name.length === 0 || name.length > 200) return false
  if (name.includes('\\') || name.startsWith('/') || name.includes('\0')) return false
  return name.split('/').every((part) => part.length > 0 && part !== '.' && part !== '..')
}

function findEocd(archive: Buffer): number | null {
  const min = Math.max(0, archive.length - 22 - 0xffff)
  for (let offset = archive.length - 22; offset >= min; offset -= 1) {
    if (archive.readUInt32LE(offset) === EOCD) return offset
  }
  return null
}

function readLocal(
  archive: Buffer,
  localOffset: number,
  method: number,
  compressedSize: number,
  uncompressedSize: number,
): Buffer | null {
  if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff) return null
  if (compressedSize > MAX_FILE_BYTES || uncompressedSize > MAX_FILE_BYTES) return null
  if (compressedSize > 0 && uncompressedSize / compressedSize > MAX_RATIO) return null
  if (localOffset + 30 > archive.length) return null
  if (archive.readUInt32LE(localOffset) !== LOCAL) return null
  const nameLength = archive.readUInt16LE(localOffset + 26)
  const extraLength = archive.readUInt16LE(localOffset + 28)
  const dataStart = localOffset + 30 + nameLength + extraLength
  if (dataStart + compressedSize > archive.length) return null
  const compressed = archive.subarray(dataStart, dataStart + compressedSize)
  if (method === 0) {
    if (compressed.length !== uncompressedSize) return null
    return Buffer.from(compressed)
  }
  if (method === 8) {
    try {
      const inflated = inflateRawSync(compressed, { maxOutputLength: MAX_FILE_BYTES })
      if (inflated.length !== uncompressedSize) return null
      return inflated
    } catch {
      return null
    }
  }
  return null
}
