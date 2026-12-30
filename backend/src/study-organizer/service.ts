import type { LearningDocumentRepository } from '../learning-docs/repository.js'
import { LearningDocumentError } from '../planning/learning-service.js'

export function createStudyOrganizerService(repository: LearningDocumentRepository) {
  return {
    load(studentId: string): unknown {
      const stored = repository.load(studentId)
      if (!stored) return emptyOrganizer()
      return JSON.parse(stored.document) as unknown
    },

    save(studentId: string, body: unknown): unknown {
      if (!isRecord(body) || !Number.isSafeInteger(body.expectedRevision) || (body.expectedRevision as number) < 0) {
        throw new LearningDocumentError(400, 'invalid_body', 'Check the study organizer.')
      }
      const document = parseOrganizer(body.document)
      if (!document) throw new LearningDocumentError(400, 'invalid_body', 'Check the study organizer.')
      const expected = body.expectedRevision as number
      if (document.revision <= expected) {
        throw new LearningDocumentError(400, 'invalid_body', 'Check the study organizer.')
      }
      const current = repository.load(studentId)
      if ((current?.revision ?? 0) !== expected) {
        throw new LearningDocumentError(409, 'changed', 'The study organizer was changed somewhere else.')
      }
      const stamp = new Date().toISOString()
      if (!repository.save(studentId, expected, document.revision, stamp, JSON.stringify(document))) {
        throw new LearningDocumentError(409, 'changed', 'The study organizer was changed somewhere else.')
      }
      return document
    },
  }
}

function emptyOrganizer() {
  return {
    version: 2,
    revision: 0,
    profile: {
      university: '',
      program: '',
      regulations: '',
      regulationsConfirmed: false,
      currentSemester: 1,
      graduationSemester: 6,
      averageGrade: null,
      totalCredits: null,
    },
    modules: [],
  }
}

function parseOrganizer(value: unknown): (Record<string, unknown> & { revision: number }) | null {
  if (!isRecord(value) || (value.version !== 1 && value.version !== 2)) return null
  if (!Number.isSafeInteger(value.revision) || (value.revision as number) < 1) return null
  if (!isRecord(value.profile) || !Array.isArray(value.modules)) return null
  return value as Record<string, unknown> & { revision: number }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}
