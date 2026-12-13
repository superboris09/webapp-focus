import { createHash } from 'node:crypto'
import { Readable } from 'node:stream'
import { crc32, deflateRawSync } from 'node:zlib'

import type { IncomingHttpHeaders } from 'node:http'

import { encodePng } from './png.js'
import type { NotesService, UploadResponse } from './service.js'
import type { PreviewTools } from './tools.js'

export const STUDENT_A = '00000000-0000-4000-8000-000000000001'
export const STUDENT_B = '00000000-0000-4000-8000-000000000002'

export function pdfBytes(extra = ''): Buffer {
  return Buffer.from(`%PDF-1.4\n${extra}`)
}

export function pngBytes(width = 2, height = 2): Buffer {
  const rgba = new Uint8Array(width * height * 4)
  for (let index = 0; index < rgba.length; index += 4) {
    rgba[index] = 20
    rgba[index + 1] = 40
    rgba[index + 2] = 60
    rgba[index + 3] = 255
  }
  return encodePng(width, height, rgba)
}

export function sha256(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex')
}

export type MultipartPart =
  | { kind: 'file'; filename: string; content: Buffer; field?: string; mime?: string }
  | { kind: 'field'; name: string; value: string }

export function multipart(parts: MultipartPart[]): { contentType: string; body: Buffer } {
  const boundary = '----focusnotesboundary'
  const chunks: Buffer[] = []
  for (const part of parts) {
    if (part.kind === 'field') {
      chunks.push(
        Buffer.from(
          `--${boundary}\r\nContent-Disposition: form-data; name="${part.name}"\r\n\r\n${part.value}\r\n`,
        ),
      )
      continue
    }
    const mime = part.mime ?? 'application/octet-stream'
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${part.field ?? 'files'}"; filename="${part.filename}"\r\nContent-Type: ${mime}\r\n\r\n`,
      ),
    )
    chunks.push(part.content)
    chunks.push(Buffer.from('\r\n'))
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`))
  return { contentType: `multipart/form-data; boundary=${boundary}`, body: Buffer.concat(chunks) }
}

export function uploadParts(
  service: NotesService,
  studentId: string,
  parts: MultipartPart[],
  headers: IncomingHttpHeaders = {},
): Promise<UploadResponse> {
  const form = multipart(parts)
  return service.upload(studentId, { ...headers, 'content-type': form.contentType }, Readable.from(form.body))
}

export function recordingTools(calls: string[] = []): PreviewTools & { calls: string[] } {
  const tools: PreviewTools & { calls: string[] } = {
    calls,
    async pdfToPng(_pdfPath, pngPath) {
      calls.push('pdf')
      const { writeFile } = await import('node:fs/promises')
      await writeFile(pngPath, pngBytes(1, 1))
      return { pageCount: 3 }
    },
    async officeToPdf(inputPath, pdfPath) {
      calls.push(`office:${inputPath}`)
      const { writeFile } = await import('node:fs/promises')
      await writeFile(pdfPath, pdfBytes('converted'))
    },
    async rasterToPng(_inputPath, pngPath) {
      calls.push('raster')
      const { writeFile } = await import('node:fs/promises')
      await writeFile(pngPath, pngBytes(1, 1))
    },
  }
  return tools
}

export function zipStored(files: { name: string; data: Buffer }[]): Buffer {
  return zipEntries(files, false)
}

export function zipDeflated(files: { name: string; data: Buffer }[]): Buffer {
  return zipEntries(files, true)
}

function zipEntries(files: { name: string; data: Buffer }[], deflate: boolean): Buffer {
  const locals: Buffer[] = []
  const centrals: Buffer[] = []
  let offset = 0
  for (const file of files) {
    const name = Buffer.from(file.name, 'utf8')
    const payload = deflate ? deflateRawSync(file.data) : file.data
    const method = deflate ? 8 : 0
    const checksum = crc32(file.data) >>> 0
    const local = Buffer.alloc(30 + name.length + payload.length)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(method, 8)
    local.writeUInt32LE(checksum, 14)
    local.writeUInt32LE(payload.length, 18)
    local.writeUInt32LE(file.data.length, 22)
    local.writeUInt16LE(name.length, 26)
    name.copy(local, 30)
    payload.copy(local, 30 + name.length)
    locals.push(local)

    const central = Buffer.alloc(46 + name.length)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(method, 10)
    central.writeUInt32LE(checksum, 16)
    central.writeUInt32LE(payload.length, 20)
    central.writeUInt32LE(file.data.length, 24)
    central.writeUInt16LE(name.length, 28)
    central.writeUInt32LE(offset, 42)
    name.copy(central, 46)
    centrals.push(central)
    offset += local.length
  }
  const centralBlob = Buffer.concat(centrals)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(files.length, 8)
  eocd.writeUInt16LE(files.length, 10)
  eocd.writeUInt32LE(centralBlob.length, 12)
  eocd.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, centralBlob, eocd])
}
