import { LearningDocumentError } from '../planning/learning-service.js'
import type { FlashcardWorkspaceRepository } from './repository.js'
import { MAX_FLASHCARD_WORKSPACE_BYTES, readWorkspace, removeStudentFlashcards, writeWorkspace } from './storage.js'

export function createFlashcardService(repository: FlashcardWorkspaceRepository, root: string) {
  return {
    revision(studentId: string): number {
      return repository.load(studentId)?.revision ?? 0
    },

    async load(studentId: string): Promise<{ revision: number; workspace: unknown }> {
      const meta = repository.load(studentId)
      if (!meta) return { revision: 0, workspace: null }
      const bytes = await readWorkspace(root, studentId)
      if (!bytes) return { revision: 0, workspace: null }
      return { revision: meta.revision, workspace: JSON.parse(bytes.toString('utf8')) as unknown }
    },

    async save(studentId: string, expectedRevision: number, bytes: Buffer): Promise<{ revision: number }> {
      if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) {
        throw new LearningDocumentError(400, 'invalid_body', 'Check the flashcard workspace.')
      }
      if (bytes.length === 0 || bytes.length > MAX_FLASHCARD_WORKSPACE_BYTES) {
        throw new LearningDocumentError(400, 'invalid_body', 'Check the flashcard workspace.')
      }
      let parsed: unknown
      try {
        parsed = JSON.parse(bytes.toString('utf8')) as unknown
      } catch {
        throw new LearningDocumentError(400, 'invalid_body', 'Check the flashcard workspace.')
      }
      if (!isWorkspace(parsed)) throw new LearningDocumentError(400, 'invalid_body', 'Check the flashcard workspace.')
      const current = repository.load(studentId)
      if ((current?.revision ?? 0) !== expectedRevision) {
        throw new LearningDocumentError(409, 'changed', 'Flashcards were changed somewhere else.')
      }
      const nextRevision = expectedRevision + 1
      const stamp = new Date().toISOString()
      const previous = await readWorkspace(root, studentId)
      await writeWorkspace(root, studentId, bytes)
      if (!repository.save(studentId, expectedRevision, nextRevision, bytes.length, stamp)) {
        if (previous) await writeWorkspace(root, studentId, previous)
        else await removeStudentFlashcards(root, studentId)
        throw new LearningDocumentError(409, 'changed', 'Flashcards were changed somewhere else.')
      }
      return { revision: nextRevision }
    },
  }
}

function isWorkspace(value: unknown): boolean {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
  const root = value as { format?: unknown; version?: unknown; stores?: unknown }
  return root.format === 'focus-flashcards-workspace' && root.version === 1 && root.stores !== null && typeof root.stores === 'object'
}
