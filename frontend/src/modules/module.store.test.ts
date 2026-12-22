import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { ModuleStorageError } from './localStorageModuleRepository.ts'
import { ModuleService } from './module.service.ts'
import { ModuleStore } from './module.store.ts'
import type { ModuleInput, StudyModule } from './module.types.ts'

beforeEach(() => { (globalThis as { __focusLanguage?: 'de' | 'en' }).__focusLanguage = 'de' })
afterEach(() => { (globalThis as { __focusLanguage?: 'de' | 'en' }).__focusLanguage = 'en' })

const input: ModuleInput = { name: 'Mathematik', examDate: null, creditPoints: 5, examAttempt: 1, difficulty: 'easy' }
const module: StudyModule = { ...input, id: '00000000-0000-4000-8000-000000000001', createdAt: '2026-11-09T12:00:00.000Z', updatedAt: '2026-11-09T12:00:00.000Z' }

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: Error) => void
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}

function setup() {
  let modules: StudyModule[] = []
  const repository = {
    list: async () => [...modules], getById: async (id: string) => modules.find(item => item.id === id) ?? null,
    create: async () => { modules = [...modules, module]; return module },
    update: async (_id: string, input: ModuleInput) => { const updated = { ...module, ...input }; modules = [updated]; return updated },
    remove: async () => { modules = [] },
  }
  return { repository, store: new ModuleStore(new ModuleService(repository)) }
}

describe('Gemeinsamer Modulzustand', () => {
  it('teilt erfolgreiche Änderungen und Fehler zwischen mehreren Ansichten', async () => {
    const { store, repository } = setup()
    const timetable: ReturnType<typeof store.getSnapshot>[] = []
    const demo: ReturnType<typeof store.getSnapshot>[] = []
    const unsubscribeTimetable = store.subscribe(() => timetable.push(store.getSnapshot()))
    const unsubscribeDemo = store.subscribe(() => demo.push(store.getSnapshot()))
    await store.ensureLoaded()
    await store.create(input)
    assert.equal(timetable.at(-1), demo.at(-1))
    assert.deepEqual(demo.at(-1)!.modules, [module])
    await store.update(module.id, { ...input, name: 'Physik' })
    assert.equal(timetable.at(-1)!.modules[0].name, 'Physik')
    assert.equal(timetable.at(-1), demo.at(-1))
    const error = new ModuleStorageError('Speicher voll')
    repository.update = async () => { throw error }
    await assert.rejects(store.update(module.id, input), cause => cause === error)
    assert.equal(timetable.at(-1)!.error, error)
    assert.equal(timetable.at(-1), demo.at(-1))
    assert.equal(demo.at(-1)!.modules[0].name, 'Physik')
    unsubscribeTimetable()
    unsubscribeDemo()
  })
  it('lädt initial nur einmal und unterstützt explizites erneutes Laden', async () => {
    const { store, repository } = setup()
    let reads = 0
    repository.list = async () => { reads++; return [module] }
    const first = store.ensureLoaded()
    assert.equal(store.ensureLoaded(), first)
    assert.equal(store.getSnapshot().isLoading, true)
    await first
    assert.equal(store.getSnapshot().hasLoaded, true)
    assert.equal(store.getSnapshot().isLoading, false)
    assert.equal(reads, 1)
    await store.reload()
    assert.equal(reads, 2)
  })

  it('veröffentlicht Änderungen erst nach erfolgreichem Speichern', async () => {
    const { store, repository } = setup()
    const pending = deferred<StudyModule>()
    repository.create = () => pending.promise
    let notifications = 0
    const unsubscribe = store.subscribe(() => { notifications++ })
    const saving = store.create(input)
    assert.equal(store.getSnapshot().isSaving, true)
    assert.deepEqual(store.getSnapshot().modules, [])
    pending.resolve(module)
    await saving
    assert.deepEqual(store.getSnapshot().modules, [module])
    assert.equal(store.getSnapshot().isSaving, false)
    assert.ok(notifications > 0)
    unsubscribe()
    const before = notifications
    await store.reload()
    assert.equal(notifications, before)
  })

  it('serialisiert Speichern, Bearbeiten, Laden und Löschen in Aufrufreihenfolge', async () => {
    const { store, repository } = setup()
    const pending = deferred<StudyModule>()
    const originalCreate = repository.create
    repository.create = async () => { await pending.promise; return originalCreate() }
    const create = store.create(input)
    const update = store.update(module.id, { ...input, name: 'Physik' })
    const reload = store.reload()
    assert.equal(store.getSnapshot().isSaving, true)
    assert.equal(store.getSnapshot().isLoading, true)
    pending.resolve(module)
    await Promise.all([create, update, reload])
    assert.equal(store.getSnapshot().modules[0].name, 'Physik')
    assert.equal(store.getSnapshot().isSaving, false)
    await store.remove(module.id)
    assert.deepEqual(store.getSnapshot().modules, [])
  })

  it('erhält Daten bei fehlgeschlagenen Änderungen und lässt Wiederholung zu', async () => {
    const { store, repository } = setup()
    await store.create(input)
    const error = new ModuleStorageError('Speicher voll')
    const originalUpdate = repository.update
    repository.update = async () => { throw error }
    await assert.rejects(store.update(module.id, { ...input, name: 'Physik' }), cause => cause === error)
    assert.equal(store.getSnapshot().modules[0].name, 'Mathematik')
    assert.equal(store.getSnapshot().error, error)
    assert.equal(store.getSnapshot().isSaving, false)
    repository.update = originalUpdate
    await store.update(module.id, { ...input, name: 'Physik' })
    assert.equal(store.getSnapshot().error, null)
    repository.remove = async () => { throw error }
    await assert.rejects(store.remove(module.id), cause => cause === error)
    assert.equal(store.getSnapshot().modules[0].name, 'Physik')
  })

  it('behält bei Ladefehlern den letzten Stand und kann erneut laden', async () => {
    const { store, repository } = setup()
    const error = new ModuleStorageError('Gesperrt')
    const originalList = repository.list
    repository.list = async () => { throw error }
    await assert.rejects(store.ensureLoaded(), cause => cause === error)
    assert.equal(store.getSnapshot().hasLoaded, false)
    assert.equal(store.getSnapshot().isLoading, false)
    repository.list = originalList
    await store.create(input)
    await store.reload()
    repository.list = async () => { throw error }
    await assert.rejects(store.reload(), cause => cause === error)
    assert.deepEqual(store.getSnapshot().modules, [module])
    assert.equal(store.getSnapshot().hasLoaded, true)
  })
})
