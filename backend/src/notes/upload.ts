import { createHash, randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { open } from 'node:fs/promises'
import type { IncomingHttpHeaders } from 'node:http'
import type { Readable } from 'node:stream'

import Busboy from 'busboy'
import type { BusboyFileStream } from 'busboy'

import {
  displayNameFromFilename,
  extensionFromFilename,
  isUuid,
  MAX_FILE_BYTES,
  MAX_FILES_PER_REQUEST,
  mimeOf,
  type Extension,
  type UploadFileError,
} from './domain.js'
import { MAX_IMAGE_BYTES, imageIsAllowed, isDecodedImage } from './image-limits.js'
import { magicMatches } from './sniff.js'
import { createIncomingDir, readHeader, removeIncomingDir } from './storage.js'

export type UploadCandidate = {
  index: number
  displayName: string
  ext: Extension
  mime: string
  tempPath: string
  size: number
  checksumSha256: string
}

export type IndexedError = UploadFileError & { index: number }

export type ParsedUpload = {
  topicId: string | null
  errors: IndexedError[]
  candidates: UploadCandidate[]
  invalid: string | null
  cleanup: () => Promise<void>
}

export type ParseLimits = {
  maxFileBytes?: number
  maxFiles?: number
}

/**
 * Multipart reader for uploads. It is not the 16 KiB JSON reader.
 * `files` is the file field. `topicId` is optional. The client's MIME type is ignored.
 */
export async function parseUpload(
  rootDir: string,
  headers: IncomingHttpHeaders,
  stream: Readable,
  limits: ParseLimits = {},
): Promise<ParsedUpload> {
  const maxFileBytes = limits.maxFileBytes ?? MAX_FILE_BYTES
  const maxFiles = limits.maxFiles ?? MAX_FILES_PER_REQUEST
  const contentType = headers['content-type']
  if (typeof contentType !== 'string' || !contentType.toLowerCase().includes('multipart/form-data')) {
    stream.resume()
    return emptyParse('Upload must be multipart/form-data.')
  }

  const batchId = randomUUID()
  let incoming: string
  try {
    incoming = await createIncomingDir(rootDir, batchId)
  } catch (error) {
    stream.resume()
    throw error
  }
  const cleanup = () => removeIncomingDir(rootDir, batchId)
  const errors: IndexedError[] = []
  const candidates: UploadCandidate[] = []
  const topicValues: string[] = []
  let topicTruncated = false
  let filesSeen = 0
  let hitFilesLimit = false
  let hitPartsLimit = false

  try {
    await new Promise<void>((resolve, reject) => {
      let parser: ReturnType<typeof Busboy>
      try {
        parser = Busboy({
          headers,
          defParamCharset: 'utf8',
          preservePath: false,
          limits: {
            fileSize: maxFileBytes + 1,
            files: maxFiles + 20,
            fields: 8,
            fieldSize: 80,
            parts: maxFiles + 28,
          },
        })
      } catch (error) {
        reject(error instanceof Error ? error : new Error('Malformed content type'))
        return
      }

      const pending: Promise<void>[] = []
      parser.on('file', (field, file, info) => {
        const index = filesSeen
        filesSeen += 1
        pending.push(
          acceptFile(field, file, info.filename, index, incoming, maxFileBytes, maxFiles, errors, candidates),
        )
      })
      parser.on('field', (name, value, info) => {
        if (name !== 'topicId') return
        if (info.valueTruncated) topicTruncated = true
        topicValues.push(value)
      })
      parser.on('filesLimit', () => {
        hitFilesLimit = true
      })
      parser.on('partsLimit', () => {
        hitPartsLimit = true
      })
      parser.on('error', reject)
      parser.on('close', () => {
        Promise.all(pending).then(() => resolve(), reject)
      })
      stream.pipe(parser)
    })
  } catch {
    stream.resume()
    await cleanup()
    return emptyParse('Upload must be multipart/form-data.')
  }

  if (hitPartsLimit) {
    await cleanup()
    return emptyParse('Upload must be multipart/form-data.')
  }
  if (hitFilesLimit) {
    errors.push({ index: filesSeen, name: 'additional files', error: 'too_many_files' })
  }
  if (filesSeen === 0 && !hitFilesLimit) {
    await cleanup()
    return emptyParse('Choose at least one file.')
  }

  const topic = readTopic(topicValues, topicTruncated)
  if (topic.invalid) {
    await cleanup()
    return { topicId: null, errors: [], candidates: [], invalid: topic.invalid, cleanup: async () => {} }
  }

  return { topicId: topic.topicId, errors, candidates, invalid: null, cleanup }
}

async function acceptFile(
  field: string,
  stream: BusboyFileStream,
  filename: string,
  index: number,
  incoming: string,
  maxFileBytes: number,
  maxFiles: number,
  errors: IndexedError[],
  candidates: UploadCandidate[],
): Promise<void> {
  const name = errorName(filename)
  if (index >= maxFiles) {
    await drain(stream)
    errors.push({ index, name, error: 'too_many_files' })
    return
  }
  if (field !== 'files') {
    await drain(stream)
    errors.push({ index, name, error: 'unsupported_type' })
    return
  }
  const ext = extensionFromFilename(filename || '')
  if (!ext) {
    await drain(stream)
    errors.push({ index, name, error: 'unsupported_type' })
    return
  }
  const tempPath = `${incoming}/${index}.bin`
  const saved = await writeCapped(stream, tempPath, maxFileBytes)
  if (saved.oversize) {
    errors.push({ index, name: displayNameFromFilename(filename, ext), error: 'too_large' })
    return
  }
  const header = await readHeader(tempPath)
  if (!magicMatches(ext, header)) {
    errors.push({ index, name: displayNameFromFilename(filename, ext), error: 'unsupported_type' })
    return
  }
  if (isDecodedImage(ext)) {
    const sample =
      saved.size > header.length && saved.size <= MAX_IMAGE_BYTES ? await readHeader(tempPath, saved.size) : header
    if (!imageIsAllowed(ext, sample, saved.size)) {
      errors.push({ index, name: displayNameFromFilename(filename, ext), error: 'image_too_large' })
      return
    }
  }
  candidates.push({
    index,
    displayName: displayNameFromFilename(filename, ext),
    ext,
    mime: mimeOf(ext),
    tempPath,
    size: saved.size,
    checksumSha256: saved.sha256,
  })
}

function readTopic(values: string[], truncated: boolean): { topicId: string | null; invalid: string | null } {
  if (truncated) return { topicId: null, invalid: 'topicId must be a UUID.' }
  if (values.length === 0) return { topicId: null, invalid: null }
  const unique = new Set(values.map((value) => value.trim().toLowerCase()))
  if (unique.size !== 1) return { topicId: null, invalid: 'topicId must be a UUID.' }
  const value = [...unique][0] ?? ''
  if (value === '') return { topicId: null, invalid: null }
  if (!isUuid(value)) return { topicId: null, invalid: 'topicId must be a UUID.' }
  return { topicId: value, invalid: null }
}

async function writeCapped(
  stream: BusboyFileStream,
  dest: string,
  maxFileBytes: number,
): Promise<{ size: number; sha256: string; oversize: boolean }> {
  const hash = createHash('sha256')
  const handle = await open(dest, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600)
  let size = 0
  let oversize = false
  try {
    for await (const piece of stream) {
      const buf = Buffer.isBuffer(piece) ? piece : Buffer.from(piece)
      if (size >= maxFileBytes) {
        oversize = true
        continue
      }
      const room = maxFileBytes - size
      const slice = buf.length > room ? buf.subarray(0, room) : buf
      if (buf.length > room) oversize = true
      hash.update(slice)
      let offset = 0
      while (offset < slice.length) {
        const { bytesWritten } = await handle.write(slice, offset)
        if (bytesWritten <= 0) throw new Error('short write')
        offset += bytesWritten
      }
      size += slice.length
    }
  } finally {
    await handle.close()
  }
  if (stream.truncated) oversize = true
  return { size, sha256: hash.digest('hex'), oversize }
}

function drain(stream: Readable): Promise<void> {
  return new Promise((resolve, reject) => {
    stream.on('error', reject)
    stream.on('end', () => resolve())
    stream.resume()
  })
}

function errorName(filename: string | undefined): string {
  const base = (filename ?? '').replace(/\\/g, '/').split('/').pop() ?? ''
  const cleaned = base.replace(/[\u0000-\u001f\u007f]/g, '').trim()
  const chars = [...(cleaned || 'unnamed')]
  return chars.slice(0, 255).join('')
}

function emptyParse(message: string): ParsedUpload {
  return {
    topicId: null,
    errors: [],
    candidates: [],
    invalid: message,
    cleanup: async () => {},
  }
}
