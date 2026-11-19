import { randomUUID } from 'node:crypto'
import type { IncomingHttpHeaders } from 'node:http'
import { Readable } from 'node:stream'

import { NOTE_FAILED, noteFilename } from './domain.js'

export type NoteUploadResult =
  | { status: 400; body: { error: string; message: string } }
  | { status: 201 | 400; body: { documents: Array<{ id: string }>; errors: unknown[] } }

export type NoteUpload = (
  studentId: string,
  headers: IncomingHttpHeaders,
  stream: Readable,
) => Promise<NoteUploadResult>

export type SavedNote = { ok: true; documentId: string } | { ok: false; message: string }

/**
 * Store a thought as a real markdown note through the existing notes upload.
 * The notes module sniffs the bytes, so this sends a small multipart body.
 */
export async function saveThoughtAsNote(
  upload: NoteUpload,
  studentId: string,
  text: string,
): Promise<SavedNote> {
  const filename = noteFilename(text).replace(/["\\\r\n]/g, '')
  const markdown = text.endsWith('\n') ? text : `${text}\n`
  const boundary = `----focusbrain${randomUUID().replace(/-/g, '')}`
  const head =
    `--${boundary}\r\n` +
    `Content-Disposition: form-data; name="files"; filename="${filename}"\r\n` +
    `Content-Type: text/markdown\r\n\r\n`
  const tail = `\r\n--${boundary}--\r\n`
  const body = Buffer.concat([
    Buffer.from(head, 'utf8'),
    Buffer.from(markdown, 'utf8'),
    Buffer.from(tail, 'utf8'),
  ])
  let result: NoteUploadResult
  try {
    result = await upload(
      studentId,
      { 'content-type': `multipart/form-data; boundary=${boundary}` },
      Readable.from(body),
    )
  } catch {
    return { ok: false, message: NOTE_FAILED }
  }
  if (result.status === 201) {
    const documentId = result.body.documents.find((document) => document.id.length > 0)?.id
    if (documentId) return { ok: true, documentId }
  }
  const message = 'message' in result.body && result.body.message.length > 0 ? result.body.message : NOTE_FAILED
  return { ok: false, message }
}
