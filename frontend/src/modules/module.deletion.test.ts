import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { deleteModuleWithConfirmation } from './module.deletion.ts'
import { LocalStorageModuleRepository, MODULE_STORAGE_KEY, ModuleStorageError } from './localStorageModuleRepository.ts'
import { ModuleService } from './module.service.ts'
import { ModuleStore } from './module.store.ts'
import { ModuleNotFoundError } from './module.repository.ts'

beforeEach(() => { (globalThis as { __focusLanguage?: 'de' | 'en' }).__focusLanguage = 'de' })
afterEach(() => { (globalThis as { __focusLanguage?: 'de' | 'en' }).__focusLanguage = 'en' })

async function setup() {
  const data = new Map<string, string>()
  let failWrite = false
  const storage = { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => {
    if (failWrite) throw new Error('QuotaExceededError')
    data.set(key, value)
  } }
  const repository = new LocalStorageModuleRepository({ storage })
  const store = new ModuleStore(new ModuleService(repository))
  await store.ensureLoaded()
  const module = await store.create({ name: 'Mathematik', examDate: null, creditPoints: 5, examAttempt: 1, difficulty: 'hard' })
  return { data, storage, store, module, failWrite: () => { failWrite = true } }
}

describe('Bestätigtes Löschen von Modulen', () => {
  it('fragt mit Modulname nach und verändert bei Abbrechen weder Zustand noch Speicher', async () => {
    const { data, store, module } = await setup()
    const before = data.get(MODULE_STORAGE_KEY)
    const snapshot = store.getSnapshot()
    let message = ''
    let removeCalls = 0
    assert.equal(await deleteModuleWithConfirmation(module, async id => { removeCalls++; await store.remove(id) }, text => {
      message = text
      return false
    }), false)
    assert.match(message, /Mathematik/)
    assert.match(message, /endgültig löschen/)
    assert.equal(removeCalls, 0)
    assert.equal(store.getSnapshot(), snapshot)
    assert.equal(data.get(MODULE_STORAGE_KEY), before)
  })

  it('löscht erst nach Bestätigung und hält den Speicher auch nach erneutem Laden leer', async () => {
    const { storage, store, module } = await setup()
    assert.equal(await deleteModuleWithConfirmation(module, store.remove, () => true), true)
    assert.deepEqual(store.getSnapshot().modules, [])
    const reloaded = new ModuleStore(new ModuleService(new LocalStorageModuleRepository({ storage })))
    await reloaded.ensureLoaded()
    assert.deepEqual(reloaded.getSnapshot().modules, [])
  })

  it('erhält bei einem Speicherfehler die Module und meldet keinen Erfolg', async () => {
    const { data, store, module, failWrite } = await setup()
    const before = data.get(MODULE_STORAGE_KEY)
    failWrite()
    await assert.rejects(deleteModuleWithConfirmation(module, store.remove, () => true), ModuleStorageError)
    assert.deepEqual(store.getSnapshot().modules, [module])
    assert.equal(data.get(MODULE_STORAGE_KEY), before)
    assert.ok(store.getSnapshot().error instanceof ModuleStorageError)
    assert.equal(store.getSnapshot().isSaving, false)
  })

  it('teilt die erfolgreiche Löschung mit allen Ansichten', async () => {
    const { store, module } = await setup()
    const timetable: number[] = []
    const demo: number[] = []
    const unsubscribeA = store.subscribe(() => timetable.push(store.getSnapshot().modules.length))
    const unsubscribeB = store.subscribe(() => demo.push(store.getSnapshot().modules.length))
    await deleteModuleWithConfirmation(module, store.remove, () => true)
    assert.equal(timetable.at(-1), 0)
    assert.deepEqual(timetable, demo)
    unsubscribeA()
    unsubscribeB()
  })

  it('behandelt inzwischen gelöschte IDs als Fehler ohne andere Module zu entfernen', async () => {
    const { store, module } = await setup()
    await assert.rejects(deleteModuleWithConfirmation({ ...module, id: '00000000-0000-4000-8000-000000000099' }, store.remove, () => true), ModuleNotFoundError)
    assert.deepEqual(store.getSnapshot().modules, [module])
  })
})
