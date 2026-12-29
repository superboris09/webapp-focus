import type { IncomingMessage, ServerResponse } from 'node:http'

import {
  decodePathSegment,
  parseRequestUrl,
  pathnameOf,
  readJsonResult,
  type SendJson,
} from '../http/request.js'
import { isBucket, TEXT_INVALID, type Bucket } from './domain.js'
import { BrainDumpError, type BrainDumpService } from './service.js'

const ITEM_PATH = /^\/api\/brain-dump\/([^/]+)$/

export type { SendJson }

/**
 * Owner routes for the brain dump. The HTTP edge resolves the student first.
 * Another student's id is not_found. A guest is rejected before this runs.
 */
export async function handleBrainDumpRequest(
  req: IncomingMessage,
  res: ServerResponse,
  studentId: string,
  service: BrainDumpService,
  sendJson: SendJson,
): Promise<void> {
  const pathname = pathnameOf(req)
  if (pathname === null) {
    req.resume()
    sendJson(res, 400, { error: 'invalid_path' })
    return
  }

  try {
    if (pathname === '/api/brain-dump') {
      await handleCollection(req, res, studentId, service, sendJson)
      return
    }
    const match = ITEM_PATH.exec(pathname)
    const id = match ? decodePathSegment(match[1]) : null
    if (!id) {
      req.resume()
      sendJson(res, 404, { error: 'not_found' })
      return
    }
    await handleItem(req, res, studentId, id, service, sendJson)
  } catch (error) {
    if (error instanceof BrainDumpError) {
      sendJson(res, error.status, { error: error.code, message: error.message })
      return
    }
    throw error
  }
}

async function handleCollection(
  req: IncomingMessage,
  res: ServerResponse,
  studentId: string,
  service: BrainDumpService,
  sendJson: SendJson,
): Promise<void> {
  if (req.method === 'GET') {
    req.resume()
    const bucket = readBucket(req)
    if (bucket === 'invalid') {
      sendJson(res, 400, { error: 'invalid_query', message: 'bucket is not a brain dump view.' })
      return
    }
    sendJson(res, 200, { items: service.list(studentId, bucket) })
    return
  }
  if (req.method !== 'POST') {
    req.resume()
    sendJson(res, 405, { error: 'method_not_allowed' })
    return
  }
  const body = await readJsonResult(req)
  if (!body.ok) {
    sendJson(res, 400, { error: 'invalid_body', message: TEXT_INVALID })
    return
  }
  const created = await service.create(studentId, body.value)
  sendJson(res, 201, created)
}

async function handleItem(
  req: IncomingMessage,
  res: ServerResponse,
  studentId: string,
  id: string,
  service: BrainDumpService,
  sendJson: SendJson,
): Promise<void> {
  if (req.method === 'PATCH') {
    const body = await readJsonResult(req)
    if (!body.ok) {
      sendJson(res, 400, { error: 'invalid_body', message: 'Nothing to update.' })
      return
    }
    sendJson(res, 200, await service.update(studentId, id, body.value))
    return
  }
  if (req.method === 'DELETE') {
    req.resume()
    service.delete(studentId, id)
    sendJson(res, 200, { ok: true })
    return
  }
  req.resume()
  sendJson(res, 405, { error: 'method_not_allowed' })
}

function readBucket(req: IncomingMessage): Bucket | null | 'invalid' {
  const url = parseRequestUrl(req)
  if (!url) return 'invalid'
  const values = url.searchParams.getAll('bucket')
  if (values.length === 0) return null
  if (values.length !== 1) return 'invalid'
  const bucket = values[0]
  return isBucket(bucket) ? bucket : 'invalid'
}
