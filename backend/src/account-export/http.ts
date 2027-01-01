import type { IncomingMessage, ServerResponse } from 'node:http'

import type { SendBytes, SendJson } from '../http/request.js'
import { IdentityError, type IdentityService } from '../identity/index.js'
import { cookieHeader } from '../http/request.js'
import type { AccountExportService } from './service.js'

export async function handleAccountExportRequest(
  identity: IdentityService,
  exporter: AccountExportService,
  req: IncomingMessage,
  res: ServerResponse,
  sendJson: SendJson,
  sendBytes: SendBytes,
): Promise<void> {
  req.resume()
  if (req.method !== 'GET') {
    sendJson(res, 405, { error: 'method_not_allowed' })
    return
  }

  try {
    const student = identity.requireStudent(cookieHeader(req))
    const payload = await exporter.collect(student)
    const bytes = Buffer.from(`${JSON.stringify(payload, null, 2)}\n`, 'utf8')
    sendBytes(res, 200, bytes, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': 'attachment; filename="focus-account-data.json"',
    })
  } catch (error) {
    if (error instanceof IdentityError && error.code === 'unauthenticated') {
      sendJson(res, 401, { error: 'unauthenticated', message: error.message })
      return
    }
    throw error
  }
}
