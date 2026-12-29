import type { IncomingMessage, ServerResponse } from 'node:http'

import { pathnameOf, type SendBytes, type SendJson } from '../http/request.js'
import { handleDocuments } from './httpDocuments.js'
import { handlePublicShare } from './httpShare.js'
import { TOPIC_PATH } from './httpShared.js'
import { handleTopics } from './httpTopics.js'
import type { NotesService } from './service.js'

export type { SendBytes, SendJson }
export { handlePublicShare }

/**
 * Owner routes. The HTTP edge resolves the student before this runs.
 * Study week and viewer heartbeats are not handled here; planning owns them.
 */
export async function handleNotesRequest(
  req: IncomingMessage,
  res: ServerResponse,
  studentId: string,
  service: NotesService,
  sendJson: SendJson,
  sendBytes: SendBytes,
): Promise<void> {
  const pathname = pathnameOf(req)
  if (pathname === null) {
    req.resume()
    sendJson(res, 400, { error: 'invalid_path' })
    return
  }

  if (pathname === '/api/notes/topics' || TOPIC_PATH.test(pathname)) {
    await handleTopics(req, res, pathname, studentId, service, sendJson)
    return
  }

  if (pathname === '/api/notes/documents' || pathname.startsWith('/api/notes/documents/')) {
    await handleDocuments(req, res, pathname, studentId, service, sendJson, sendBytes)
    return
  }

  req.resume()
  sendJson(res, 404, { error: 'not_found' })
}
