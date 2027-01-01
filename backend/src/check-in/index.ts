/**
 * Energy and mood check-in.
 *
 * One student's short check-ins. Each row lives in `check_ins`.
 * A guest never reaches this module.
 */

import type { IncomingMessage, ServerResponse } from 'node:http'

import { handleCheckInRequest, type SendJson } from './http.js'
import type { CheckInRepository } from './repository.js'
import { createCheckInService } from './service.js'

export function createCheckIn(repository: CheckInRepository) {
  const service = createCheckInService(repository)
  return {
    name: 'check-in' as const,
    implemented: true as const,
    list(studentId: string) {
      return service.list(studentId)
    },
    handleRequest(req: IncomingMessage, res: ServerResponse, studentId: string, sendJson: SendJson) {
      return handleCheckInRequest(req, res, studentId, service, sendJson)
    },
  }
}

export { createCheckInService, CheckInError } from './service.js'
export type { CheckInService, CheckInView, SavedCheckIn } from './service.js'
export type { CheckInRepository, CheckInRow } from './repository.js'
