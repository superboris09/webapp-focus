import type { IncomingMessage, ServerResponse } from 'node:http'

import { BodyError, pathnameOf, queryValue, type SendJson } from '../http/request.js'
import { readBytes } from '../http/read-bytes.js'
import { LearningDocumentError } from '../planning/learning-service.js'
import type { createFlashcardService } from './service.js'
import { MAX_FLASHCARD_WORKSPACE_BYTES } from './storage.js'

export async function handleFlashcardRequest(
  req: IncomingMessage,
  res: ServerResponse,
  studentId: string,
  service: ReturnType<typeof createFlashcardService>,
  sendJson: SendJson,
): Promise<void> {
  if (pathnameOf(req) !== '/api/flashcards/workspace') {
    req.resume()
    sendJson(res, 404, { error: 'not_found' })
    return
  }
  try {
    if (req.method === 'GET') {
      req.resume()
      if (queryValue(req, 'meta') === '1') {
        sendJson(res, 200, { revision: service.revision(studentId), workspace: null })
        return
      }
      sendJson(res, 200, await service.load(studentId))
      return
    }
    if (req.method !== 'PUT') {
      req.resume()
      sendJson(res, 405, { error: 'method_not_allowed' })
      return
    }
    const expectedRaw = queryValue(req, 'expectedRevision')
    const expectedRevision = expectedRaw === null ? Number.NaN : Number(expectedRaw)
    let bytes: Buffer
    try {
      bytes = await readBytes(req, MAX_FLASHCARD_WORKSPACE_BYTES)
    } catch (error) {
      if (error instanceof BodyError) {
        sendJson(res, 400, { error: 'invalid_body' })
        return
      }
      throw error
    }
    sendJson(res, 200, await service.save(studentId, expectedRevision, bytes))
  } catch (error) {
    if (error instanceof LearningDocumentError) {
      sendJson(res, error.status, { error: error.code, message: error.message })
      return
    }
    throw error
  }
}
