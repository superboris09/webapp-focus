import type { LearningDocumentRepository } from '../learning-docs/repository.js'

export class LearningDocumentError extends Error {
  constructor(
    readonly status: 400 | 409,
    readonly code: 'invalid_body' | 'changed',
    message: string,
  ) {
    super(message)
    this.name = 'LearningDocumentError'
  }
}

export type PlanningSettingsView = {
  revision: number
  updatedAt: string | null
  settings: unknown
}

export function createPlanningSettingsService(repository: LearningDocumentRepository) {
  return {
    load(studentId: string): PlanningSettingsView {
      const stored = repository.load(studentId)
      if (!stored) {
        return {
          revision: 0,
          updatedAt: null,
          settings: {
            profile: null,
            commitments: [],
            commitmentExceptions: [],
            absences: [],
            dayOverrides: [],
            moduleDemands: [],
          },
        }
      }
      return {
        revision: stored.revision,
        updatedAt: stored.updatedAt,
        settings: JSON.parse(stored.document) as unknown,
      }
    },

    save(studentId: string, body: unknown): PlanningSettingsView {
      if (!isRecord(body) || !Number.isSafeInteger(body.expectedRevision) || (body.expectedRevision as number) < 0) {
        throw new LearningDocumentError(400, 'invalid_body', 'Check the planning settings.')
      }
      if (!isRecord(body.settings)) throw new LearningDocumentError(400, 'invalid_body', 'Check the planning settings.')
      const expected = body.expectedRevision as number
      const current = repository.load(studentId)
      if ((current?.revision ?? 0) !== expected) {
        throw new LearningDocumentError(409, 'changed', 'Planning settings were changed somewhere else.')
      }
      const stamp = nextStamp(current?.updatedAt ?? null)
      const nextRevision = expected + 1
      const document = JSON.stringify(body.settings)
      if (!repository.save(studentId, expected, nextRevision, stamp, document)) {
        throw new LearningDocumentError(409, 'changed', 'Planning settings were changed somewhere else.')
      }
      return { revision: nextRevision, updatedAt: stamp, settings: body.settings }
    },
  }
}

export function createLearningActivityService(
  repository: LearningDocumentRepository,
  revisions: {
    modules(studentId: string): number
    planning(studentId: string): number
  },
) {
  return {
    load(studentId: string): unknown {
      const stored = repository.load(studentId)
      if (!stored) return emptyActivity()
      return JSON.parse(stored.document) as unknown
    },

    save(studentId: string, body: unknown): unknown {
      if (!isRecord(body) || !Number.isSafeInteger(body.expectedRevision) || (body.expectedRevision as number) < 0) {
        throw new LearningDocumentError(400, 'invalid_body', 'Check the learning data.')
      }
      const document = parseActivity(body.document)
      if (!document) throw new LearningDocumentError(400, 'invalid_body', 'Check the learning data.')
      const expected = body.expectedRevision as number
      if (document.revision <= expected) {
        throw new LearningDocumentError(400, 'invalid_body', 'Check the learning data.')
      }
      if (body.expectedModuleRevision !== undefined) {
        if (!Number.isSafeInteger(body.expectedModuleRevision) || revisions.modules(studentId) !== body.expectedModuleRevision) {
          throw new LearningDocumentError(409, 'changed', 'The week was changed somewhere else.')
        }
      }
      if (body.expectedPlanningRevision !== undefined) {
        if (
          !Number.isSafeInteger(body.expectedPlanningRevision) ||
          revisions.planning(studentId) !== body.expectedPlanningRevision
        ) {
          throw new LearningDocumentError(409, 'changed', 'The week was changed somewhere else.')
        }
      }
      const current = repository.load(studentId)
      if ((current?.revision ?? 0) !== expected) {
        throw new LearningDocumentError(409, 'changed', 'The week was changed somewhere else.')
      }
      const updatedAt = typeof document.updatedAt === 'string' ? document.updatedAt : nextStamp(current?.updatedAt ?? null)
      if (!repository.save(studentId, expected, document.revision, updatedAt, JSON.stringify(document))) {
        throw new LearningDocumentError(409, 'changed', 'The week was changed somewhere else.')
      }
      return document
    },
  }
}

function emptyActivity() {
  return {
    version: 3,
    revision: 0,
    updatedAt: null,
    blocks: [],
    archivedBlocks: [],
    acceptedPlans: [],
    sessions: [],
    sessionReceipts: [],
    sessionHistory: [],
    weeklyGoalSnapshots: [],
  }
}

function parseActivity(value: unknown): (Record<string, unknown> & { revision: number; updatedAt: unknown }) | null {
  if (!isRecord(value) || value.version !== 3 || !Number.isSafeInteger(value.revision) || (value.revision as number) < 1) {
    return null
  }
  for (const key of [
    'blocks',
    'archivedBlocks',
    'acceptedPlans',
    'sessions',
    'sessionReceipts',
    'sessionHistory',
    'weeklyGoalSnapshots',
  ]) {
    if (!Array.isArray(value[key])) return null
  }
  return value as Record<string, unknown> & { revision: number; updatedAt: unknown }
}

function nextStamp(previous: string | null): string {
  const now = new Date().toISOString()
  if (previous && previous > now) return previous
  return now
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}
