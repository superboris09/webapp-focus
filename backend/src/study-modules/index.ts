import type { IncomingMessage, ServerResponse } from 'node:http'

import type { SendJson } from '../http/request.js'
import { handleStudyModuleRequest } from './http.js'
import type { StudyModuleRepository } from './repository.js'
import { createStudyModuleService } from './service.js'

export function createStudyModules(repository: StudyModuleRepository) {
  const service = createStudyModuleService(repository)
  return {
    name: 'study-modules' as const,
    implemented: true as const,
    revision(studentId: string) {
      return service.list(studentId).revision
    },
    list(studentId: string) {
      return service.list(studentId)
    },
    handleRequest(req: IncomingMessage, res: ServerResponse, studentId: string, sendJson: SendJson) {
      return handleStudyModuleRequest(req, res, studentId, service, sendJson)
    },
  }
}

export { SqliteStudyModuleRepository } from './sqlite-repository.js'
