import { t } from '../../../../i18n/translate'
import { unzipSync, zipSync } from 'fflate'

export const MAX_APKG_BYTES = 40 * 1024 * 1024
export const MAX_UNCOMPRESSED_BYTES = 80 * 1024 * 1024
export const MAX_ZIP_ENTRIES = 4000

const EOCD_SIGNATURE = 0x06054b50
const CENTRAL_SIGNATURE = 0x02014b50

export function isSafeZipName(name: string): boolean {
  return (
    name.length > 0 &&
    name.length <= 180 &&
    !name.startsWith('.') &&
    !name.includes('..') &&
    !name.includes('/') &&
    !name.includes('\\') &&
    !name.includes('\0') &&
    /^[A-Za-z0-9._-]+$/.test(name)
  )
}

export function unzipApkg(bytes: Uint8Array): Map<string, Uint8Array> {
  if (bytes.length < 22) {
    throw new Error(t('flashcards.zip.damaged'))
  }

  if (bytes.length > MAX_APKG_BYTES) {
    throw new Error(t('flashcards.zip.tooLarge'))
  }

  const declared = readCentralDirectory(bytes)
  if (declared.reduce((sum, entry) => sum + entry.uncompressedSize, 0) > MAX_UNCOMPRESSED_BYTES || new Set(declared.map(entry => entry.name)).size !== declared.length) {
    throw new Error(t('flashcards.zip.unpackedTooLargeOrDup'))
  }
  const extracted = inflate(bytes)

  if (extracted.size !== declared.length) {
    throw new Error(t('flashcards.zip.damaged'))
  }

  let total = 0
  const files = new Map<string, Uint8Array>()

  for (const entry of declared) {
    const content = extracted.get(entry.name)

    if (!content || content.length !== entry.uncompressedSize) {
      throw new Error(t('flashcards.zip.damaged'))
    }

    total += content.length

    if (total > MAX_UNCOMPRESSED_BYTES) {
      throw new Error(t('flashcards.zip.unpackedTooLarge'))
    }

    files.set(entry.name, content)
  }

  return files
}

export function zipTestArchive(files: Record<string, Uint8Array>): Uint8Array {
  return zipSync(files)
}

type DeclaredEntry = { name: string; uncompressedSize: number }

function readCentralDirectory(bytes: Uint8Array): DeclaredEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const eocd = findEocd(bytes, view)

  if (eocd === null) {
    throw new Error(t('flashcards.zip.damaged'))
  }

  const entryCount = view.getUint16(eocd + 10, true)
  const directorySize = view.getUint32(eocd + 12, true)
  const directoryOffset = view.getUint32(eocd + 16, true)

  if (entryCount > MAX_ZIP_ENTRIES || directoryOffset + directorySize > bytes.length) {
    throw new Error(t('flashcards.zip.tooManyEntries'))
  }

  const entries: DeclaredEntry[] = []
  let offset = directoryOffset

  for (let index = 0; index < entryCount; index += 1) {
    if (offset + 46 > bytes.length || view.getUint32(offset, true) !== CENTRAL_SIGNATURE) {
      throw new Error(t('flashcards.zip.damaged'))
    }

    const flags = view.getUint16(offset + 8, true)
    const method = view.getUint16(offset + 10, true)
    const compressedSize = view.getUint32(offset + 20, true)
    const uncompressedSize = view.getUint32(offset + 24, true)
    const nameLength = view.getUint16(offset + 28, true)
    const extraLength = view.getUint16(offset + 30, true)
    const commentLength = view.getUint16(offset + 32, true)
    const nameStart = offset + 46
    const nameEnd = nameStart + nameLength

    if (nameEnd > bytes.length) {
      throw new Error(t('flashcards.zip.damaged'))
    }

    const name = new TextDecoder().decode(bytes.subarray(nameStart, nameEnd))

    if (!isSafeZipName(name)) {
      throw new Error(t('flashcards.zip.unsafePath'))
    }

    if ((flags & 1) !== 0) {
      throw new Error(t('flashcards.zip.encrypted'))
    }

    if (method !== 0 && method !== 8) {
      throw new Error(t('flashcards.zip.compression'))
    }

    if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff || uncompressedSize > MAX_UNCOMPRESSED_BYTES) {
      throw new Error(t('flashcards.zip.unpackedTooLarge'))
    }

    entries.push({ name, uncompressedSize })
    offset = nameEnd + extraLength + commentLength
  }

  return entries
}

function findEocd(bytes: Uint8Array, view: DataView): number | null {
  const start = Math.max(0, bytes.length - 22 - 65535)

  for (let offset = bytes.length - 22; offset >= start; offset -= 1) {
    if (view.getUint32(offset, true) === EOCD_SIGNATURE) {
      return offset
    }
  }

  return null
}

function inflate(bytes: Uint8Array): Map<string, Uint8Array> {
  try {
    const unzipped = unzipSync(bytes)
    return new Map(Object.entries(unzipped))
  } catch {
    throw new Error(t('flashcards.zip.damaged'))
  }
}
