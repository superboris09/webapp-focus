import type { IncomingMessage, ServerResponse } from 'node:http'

/** Default byte cap for JSON request bodies. Multipart note uploads use their own reader. */
export const DEFAULT_MAX_JSON_BYTES = 16 * 1024

export type SendJson = (
  res: ServerResponse,
  status: number,
  body: unknown,
  setCookie?: string | string[],
) => void

export type SendBytes = (
  res: ServerResponse,
  status: number,
  bytes: Buffer,
  headers: Record<string, string>,
) => void

export type SendRedirect = (res: ServerResponse, location: string, cookies: string[]) => void

export class BodyError extends Error {
  constructor(readonly code: 'empty' | 'invalid_json' | 'too_large') {
    super(code)
    this.name = 'BodyError'
  }
}

export function readJson(
  req: IncomingMessage,
  options?: { allowEmpty?: boolean; maxBytes?: number },
): Promise<unknown> {
  const maxBytes = options?.maxBytes ?? DEFAULT_MAX_JSON_BYTES
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    let settled = false

    req.on('data', (chunk: Buffer) => {
      if (settled) return
      size += chunk.length
      if (size > maxBytes) {
        settled = true
        reject(new BodyError('too_large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })

    req.on('end', () => {
      if (settled) return
      settled = true
      const raw = Buffer.concat(chunks).toString('utf8').trim()
      if (raw.length === 0) {
        if (options?.allowEmpty) {
          resolve(null)
          return
        }
        reject(new BodyError('empty'))
        return
      }
      try {
        resolve(JSON.parse(raw) as unknown)
      } catch {
        reject(new BodyError('invalid_json'))
      }
    })

    req.on('error', () => {
      if (settled) return
      settled = true
      reject(new BodyError('invalid_json'))
    })
  })
}

export async function readJsonResult(
  req: IncomingMessage,
  maxBytes = DEFAULT_MAX_JSON_BYTES,
): Promise<{ ok: true; value: unknown } | { ok: false }> {
  try {
    const value = await readJson(req, { maxBytes })
    return { ok: true, value }
  } catch (error) {
    if (error instanceof BodyError) return { ok: false }
    throw error
  }
}

export function parseRequestUrl(req: IncomingMessage): URL | null {
  try {
    return new URL(req.url ?? '/', 'http://127.0.0.1')
  } catch {
    return null
  }
}

export function pathnameOf(req: IncomingMessage): string | null {
  return parseRequestUrl(req)?.pathname ?? null
}

export function queryParams(req: IncomingMessage): URLSearchParams {
  return parseRequestUrl(req)?.searchParams ?? new URLSearchParams()
}

export function queryValue(req: IncomingMessage, name: string): string | null {
  const values = queryParams(req).getAll(name)
  return values.length === 1 ? (values[0] ?? null) : null
}

export function decodePathSegment(raw: string | undefined): string | null {
  if (raw === undefined || raw.length === 0) return null
  try {
    return decodeURIComponent(raw)
  } catch {
    return null
  }
}

export function cookieHeader(req: IncomingMessage): string | undefined {
  const value = req.headers.cookie
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}
