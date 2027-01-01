/**
 * Weekly reflection.
 *
 * One calm recap for a Monday-to-Sunday week, plus the reflection the student
 * writes for that week. Rows live in `weekly_reflections`. A guest never
 * reaches this module.
 */

import type { IncomingMessage, ServerResponse } from 'node:http'

import { handleReflectionRequest, type SendJson } from './http.js'
import type { ReflectionRepository } from './repository.js'
import { createReflectionService } from './service.js'

export function createReflection(repository: ReflectionRepository) {
  const service = createReflectionService(repository)
  return {
    name: 'reflection' as const,
    implemented: true as const,
    list(studentId: string) {
      return service.list(studentId)
    },
    handleRequest(req: IncomingMessage, res: ServerResponse, studentId: string, sendJson: SendJson) {
      return handleReflectionRequest(req, res, studentId, service, sendJson)
    },
  }
}

export { createReflectionService, ReflectionError } from './service.js'
export type { ReflectionService, SavedReflection } from './service.js'
export type { ReflectionRepository, ReflectionRow } from './repository.js'
