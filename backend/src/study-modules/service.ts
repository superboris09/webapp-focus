import { randomUUID } from 'node:crypto'

import { UniqueConstraintError } from '../storage/errors.js'
import { isModuleId, parseModuleInput, parseStoredModule, type StudyModule } from './domain.js'
import type { StudyModuleRepository, StudyModuleSet } from './repository.js'

export class StudyModuleError extends Error {
  constructor(
    readonly status: 400 | 404 | 409,
    readonly code: 'invalid_body' | 'not_found' | 'conflict' | 'changed',
    message: string,
  ) {
    super(message)
    this.name = 'StudyModuleError'
  }
}

export type StudyModuleService = {
  list(studentId: string): StudyModuleSet
  get(studentId: string, id: string): StudyModule
  create(studentId: string, body: unknown): StudyModule
  update(studentId: string, id: string, body: unknown): StudyModule
  remove(studentId: string, id: string): void
  replace(studentId: string, body: unknown): StudyModuleSet
}

export function createStudyModuleService(
  repository: StudyModuleRepository,
  now: () => Date = () => new Date(),
): StudyModuleService {
  return {
    list(studentId) {
      return repository.load(studentId)
    },

    get(studentId, id) {
      if (!isModuleId(id)) throw new StudyModuleError(404, 'not_found', 'That subject was not found.')
      const module = repository.find(studentId, id)
      if (!module) throw new StudyModuleError(404, 'not_found', 'That subject was not found.')
      return module
    },

    create(studentId, body) {
      const input = parseModuleInput(body)
      if (!input) throw new StudyModuleError(400, 'invalid_body', 'Check the subject details.')
      const requestedId =
        body !== null && typeof body === 'object' && !Array.isArray(body) && 'id' in body
          ? (body as { id?: unknown }).id
          : undefined
      const id = requestedId === undefined ? randomUUID() : requestedId
      if (!isModuleId(id)) throw new StudyModuleError(400, 'invalid_body', 'Check the subject details.')
      if (repository.findAny(id)) throw new StudyModuleError(409, 'conflict', 'That subject could not be saved.')
      const stamp = now().toISOString()
      const module: StudyModule = { ...input, id, createdAt: stamp, updatedAt: stamp }
      const nextRevision = repository.load(studentId).revision + 1
      try {
        repository.insert(studentId, module, nextRevision, stamp)
      } catch (error) {
        if (error instanceof UniqueConstraintError) {
          throw new StudyModuleError(409, 'conflict', 'That subject could not be saved.')
        }
        throw error
      }
      return module
    },

    update(studentId, id, body) {
      const current = this.get(studentId, id)
      const input = parseModuleInput(body)
      if (!input) throw new StudyModuleError(400, 'invalid_body', 'Check the subject details.')
      const stamp = [current.updatedAt, now().toISOString()].sort().at(-1)!
      const module: StudyModule = { ...input, id: current.id, createdAt: current.createdAt, updatedAt: stamp }
      const nextRevision = repository.load(studentId).revision + 1
      if (!repository.update(studentId, module, nextRevision, stamp)) {
        throw new StudyModuleError(404, 'not_found', 'That subject was not found.')
      }
      return module
    },

    remove(studentId, id) {
      this.get(studentId, id)
      const stamp = now().toISOString()
      const nextRevision = repository.load(studentId).revision + 1
      if (!repository.remove(studentId, id, nextRevision, stamp)) {
        throw new StudyModuleError(404, 'not_found', 'That subject was not found.')
      }
    },

    replace(studentId, body) {
      if (body === null || typeof body !== 'object' || Array.isArray(body)) {
        throw new StudyModuleError(400, 'invalid_body', 'Check the subject details.')
      }
      const record = body as { expectedRevision?: unknown; modules?: unknown }
      if (!Number.isSafeInteger(record.expectedRevision) || (record.expectedRevision as number) < 0 || !Array.isArray(record.modules)) {
        throw new StudyModuleError(400, 'invalid_body', 'Check the subject details.')
      }
      const modules: StudyModule[] = []
      for (const row of record.modules) {
        const parsed = parseStoredModule(row)
        if (!parsed) throw new StudyModuleError(400, 'invalid_body', 'Check the subject details.')
        modules.push(parsed)
      }
      if (new Set(modules.map((module) => module.id)).size !== modules.length) {
        throw new StudyModuleError(400, 'invalid_body', 'Check the subject details.')
      }
      for (const module of modules) {
        const existing = repository.findAny(module.id)
        if (existing && existing.studentId !== studentId) {
          throw new StudyModuleError(409, 'conflict', 'That subject could not be saved.')
        }
      }
      const stamp = now().toISOString()
      const nextRevision = (record.expectedRevision as number) + 1
      if (!repository.replaceAll(studentId, modules, record.expectedRevision as number, nextRevision, stamp)) {
        throw new StudyModuleError(409, 'changed', 'Subjects were changed somewhere else. This copy was not saved.')
      }
      return repository.load(studentId)
    },
  }
}
