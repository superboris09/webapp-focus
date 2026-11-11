import type { IncomingMessage, ServerResponse } from 'node:http'

import type { UploadResponse } from './service'

const DOCUMENT_PATH = /^\/api\/notes\/documents\/([^/]+)$/

type SendJson = (res: ServerResponse, status: number, body: unknown) => void

export type NotesHttpApi = {
  upload: NotesUploader
  getDocument: (studentId: string, documentId: string) => Promise<UploadDocument | null>
}

type NotesUploader = (
  studentId: string,
  headers: IncomingMessage['headers'],
  stream: IncomingMessage,
) => Promise<UploadResponse>

type UploadDocument = {
  id: string
}

/**
 * Owner routes mounted by the HTTP server. Guests are rejected before this runs.
 * Topics, progress, study sessions, and share links are intentionally absent.
 */
export async function handleNotesRequest(
  req: IncomingMessage,
  res: ServerResponse,
  studentId: string,
  api: NotesHttpApi,
  sendJson: SendJson,
): Promise<void> {
  const pathname = pathnameOf(req)
  if (pathname === '/api/notes/documents') {
    if (req.method !== 'POST') {
      req.resume()
      sendJson(res, 405, { error: 'method_not_allowed' })
      return
    }
    const result = await api.upload(studentId, req.headers, req)
    sendJson(res, result.status, result.body)
    return
  }

  const match = pathname === null ? null : DOCUMENT_PATH.exec(pathname)
  if (match) {
    if (req.method !== 'GET') {
      req.resume()
      sendJson(res, 405, { error: 'method_not_allowed' })
      return
    }
    req.resume()
    const id = decodeId(match[1])
    if (id === null) {
      sendJson(res, 404, { error: 'not_found' })
      return
    }
    const document = await api.getDocument(studentId, id)
    if (!document) {
      sendJson(res, 404, { error: 'not_found' })
      return
    }
    sendJson(res, 200, document)
    return
  }

  req.resume()
  sendJson(res, 404, { error: 'not_found' })
}

function pathnameOf(req: IncomingMessage): string | null {
  try {
    return new URL(req.url ?? '/', 'http://127.0.0.1').pathname
  } catch {
    return null
  }
}

function decodeId(raw: string | undefined): string | null {
  if (raw === undefined || raw.length === 0) return null
  try {
    return decodeURIComponent(raw)
  } catch {
    return null
  }
}
