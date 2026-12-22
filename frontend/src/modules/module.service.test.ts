import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { LocalStorageModuleRepository, ModuleStorageError } from './localStorageModuleRepository.ts'
import { ModuleNotFoundError, type ModuleRepository } from './module.repository.ts'
import { ModuleService } from './module.service.ts'
import type { ModuleInput, StudyModule } from './module.types.ts'
import { ModuleValidationError } from './module.validation.ts'

beforeEach(() => { (globalThis as { __focusLanguage?: 'de' | 'en' }).__focusLanguage = 'de' })
afterEach(() => { (globalThis as { __focusLanguage?: 'de' | 'en' }).__focusLanguage = 'en' })

const input: ModuleInput = { name: 'Mathematik', examDate: null, creditPoints: 5, examAttempt: 1, difficulty: 'hard' }
const id = '00000000-0000-4000-8000-000000000001'

describe('ModuleService', () => {
  it('führt normalisiertes CRUD über das bestehende Repository aus', async () => {
    let raw: string | null = null
    const service = new ModuleService(new LocalStorageModuleRepository({
      storage: { getItem: () => raw, setItem: (_key, value) => { raw = value } }, createId: () => id,
    }))
    assert.deepEqual(await service.list(), [])
    const created = await service.create({ ...input, name: ' Mathematik ', password: 'nicht speichern' })
    assert.equal(created.name, 'Mathematik')
    assert.equal(raw!.includes('nicht speichern'), false)
    assert.deepEqual(await service.getById(id), created)
    const updated = await service.update(id, { ...input, name: 'Physik' })
    assert.equal(updated.name, 'Physik')
    assert.deepEqual(await service.list(), [updated])
    await service.remove(id)
    assert.deepEqual(await service.list(), [])
  })

  it('validiert zentral vor jedem Repository-Zugriff', async () => {
    let calls = 0
    const unexpected = async (): Promise<never> => { calls++; throw new Error('Unerwarteter Repository-Zugriff') }
    const service = new ModuleService({ list: unexpected, getById: unexpected, create: unexpected, update: unexpected, remove: unexpected })
    await assert.rejects(service.create({ ...input, creditPoints: '' }), ModuleValidationError)
    await assert.rejects(service.update(id, { ...input, examDate: '2025-02-29' }), ModuleValidationError)
    await assert.rejects(service.getById(''), ModuleNotFoundError)
    await assert.rejects(service.remove('falsch'), ModuleNotFoundError)
    assert.equal(calls, 0)
  })

  it('behandelt unbekannte gültige IDs ohne Schreibzugriff', async () => {
    let writes = 0
    const service = new ModuleService({ list: async () => [], getById: async () => null,
      create: async () => { throw new Error('Nicht erwartet') },
      update: async () => { writes++; throw new Error('Nicht erwartet') }, remove: async () => { writes++ } })
    await assert.rejects(service.getById(id), ModuleNotFoundError)
    await assert.rejects(service.update(id, input), ModuleNotFoundError)
    await assert.rejects(service.remove(id), ModuleNotFoundError)
    assert.equal(writes, 0)
  })

  for (const operation of ['list', 'getById', 'create', 'update', 'remove'] as const) {
    it(`erhält Speicherfehler bei ${operation}`, async () => {
      const error = new ModuleStorageError('Speicher nicht verfügbar')
      const module: StudyModule = { ...input, id, createdAt: '2026-11-09T12:00:00.000Z', updatedAt: '2026-11-09T12:00:00.000Z' }
      const repository: ModuleRepository = { list: async () => [module], getById: async () => module,
        create: async () => module, update: async () => module, remove: async () => undefined }
      Object.assign(repository, { [operation]: async () => { throw error } })
      const service = new ModuleService(repository)
      const run = { list: () => service.list(), getById: () => service.getById(id), create: () => service.create(input),
        update: () => service.update(id, input), remove: () => service.remove(id) }
      await assert.rejects(run[operation], cause => cause === error)
    })
  }
})
