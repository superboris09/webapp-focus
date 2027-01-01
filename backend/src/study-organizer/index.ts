import type { IncomingMessage, ServerResponse } from 'node:http'

import type { SendJson } from '../http/request.js'
import type { LearningDocumentRepository } from '../learning-docs/repository.js'
import { handleStudyOrganizerRequest } from './http.js'
import { createStudyOrganizerService } from './service.js'

export function createStudyOrganizer(repository: LearningDocumentRepository) {
  const service = createStudyOrganizerService(repository)
  return {
    name: 'study-organizer' as const,
    implemented: true as const,
    load(studentId: string) {
      return service.load(studentId)
    },
    handleRequest(req: IncomingMessage, res: ServerResponse, studentId: string, sendJson: SendJson) {
      return handleStudyOrganizerRequest(req, res, studentId, service, sendJson)
    },
  }
}
