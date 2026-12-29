import type { IncomingMessage, ServerResponse } from 'node:http'

import { isUuid, type DocumentFilter } from './domain.js'
import type { FilePayload, LibraryResult } from './library.js'
import { parseRequestUrl, type SendJson } from '../http/request.js'

export const DOCUMENT_ACTION = /^\/api\/notes\/documents\/([^/]+)(?:\/(file|thumb|progress|share))?$/
export const TOPIC_PATH = /^\/api\/notes\/topics\/([^/]+)$/
export const SHARE_FILE = /^\/api\/share\/n\/([^/]+)\/file$/
export const SHARE_PATH = /^\/api\/share\/n\/([^/]+)$/

export function sendLibrary<T>(res: ServerResponse, result: LibraryResult<T>, sendJson: SendJson): void {
  if (!result.ok) {
    sendJson(res, result.status, result.body)
    return
  }
  sendJson(res, result.status, result.value)
}

export function readDocumentFilter(req: IncomingMessage): DocumentFilter | 'invalid' {
  const url = parseRequestUrl(req)
  if (!url) return 'invalid'
  const values = url.searchParams.getAll('topicId')
  if (values.length === 0) return { kind: 'all' }
  if (values.length !== 1) return 'invalid'
  const value = values[0] ?? ''
  if (value === 'uncategorized') return { kind: 'uncategorized' }
  const id = value.toLowerCase()
  if (isUuid(id)) return { kind: 'topic', id }
  return 'invalid'
}

export function readKind(req: IncomingMessage): 'original' | 'preview' | 'invalid' {
  const url = parseRequestUrl(req)
  if (!url) return 'invalid'
  const values = url.searchParams.getAll('kind')
  if (values.length !== 1) return 'invalid'
  if (values[0] === 'original' || values[0] === 'preview') return values[0]
  return 'invalid'
}

export function shareDays(body: Record<string, unknown>): number | null {
  if (!Object.hasOwn(body, 'expiresInDays')) return 7
  const value = body.expiresInDays
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 7) return null
  return value
}

export function sharePageUrl(req: IncomingMessage, token: string): string {
  const configured = publicOrigin(process.env.NOTES_PUBLIC_ORIGIN)
  const origin = configured ?? publicOrigin(typeof req.headers.origin === 'string' ? req.headers.origin : undefined)
  const path = `/share/n/${token}`
  return origin ? `${origin}${path}` : path
}

function publicOrigin(value: string | undefined): string | null {
  if (!value) return null
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return null
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
  if (url.username || url.password) return null
  if (url.pathname !== '/' || url.search || url.hash) return null
  return url.origin
}

export function fileHeaders(file: FilePayload): Record<string, string> {
  return {
    'Content-Type': file.contentType,
    'Content-Disposition': contentDisposition(file.disposition, file.filename),
  }
}

function contentDisposition(disposition: 'inline' | 'attachment', filename: string): string {
  const ascii = filename.replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '_') || 'download'
  const encoded = encodeURIComponent(filename).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)
  return `${disposition}; filename="${ascii}"; filename*=UTF-8''${encoded}`
}
