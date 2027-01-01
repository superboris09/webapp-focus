import type { IncomingMessage, ServerResponse } from 'node:http'

import type { SendJson } from '../http/request.js'
import { handleFlashcardRequest } from './http.js'
import type { FlashcardWorkspaceRepository } from './repository.js'
import { createFlashcardService } from './service.js'
import { FLASHCARDS_ROOT, removeStudentFlashcards } from './storage.js'

export function createFlashcards(repository: FlashcardWorkspaceRepository, root = FLASHCARDS_ROOT) {
  const service = createFlashcardService(repository, root)
  return {
    name: 'flashcards' as const,
    implemented: true as const,
    removeStudentFiles(studentId: string) {
      return removeStudentFlashcards(root, studentId)
    },
    load(studentId: string) {
      return service.load(studentId)
    },
    handleRequest(req: IncomingMessage, res: ServerResponse, studentId: string, sendJson: SendJson) {
      return handleFlashcardRequest(req, res, studentId, service, sendJson)
    },
  }
}

export { FLASHCARDS_ROOT } from './storage.js'
export { SqliteFlashcardWorkspaceRepository } from './repository.js'
