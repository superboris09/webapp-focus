import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { LocalStorageModuleRepository, MODULE_STORAGE_KEY, ModuleStorageError, type ModuleStorage } from './localStorageModuleRepository.ts'
import { ModuleNotFoundError } from './module.repository.ts'
import { ModuleValidationError } from './module.validation.ts'
import type { ModuleInput } from './module.types.ts'

beforeEach(() => { (globalThis as { __focusLanguage?: 'de' | 'en' }).__focusLanguage = 'de' })
afterEach(() => { (globalThis as { __focusLanguage?: 'de' | 'en' }).__focusLanguage = 'en' })

const input: ModuleInput = { name: 'Mathematik', examDate: '2027-02-28', creditPoints: 5, examAttempt: 1, difficulty: 'hard' }
const firstId = '00000000-0000-4000-8000-000000000001'

function setup() {
  const values = new Map<string, string>([['focus-theme', 'dark']])
  let failWrite = false
  let failRead = false
  let sequence = 0
  let time = '2026-11-09T12:00:00.000Z'
  const storage: ModuleStorage = {
    getItem(key) { if (failRead) throw new Error('SecurityError'); return values.get(key) ?? null },
    setItem(key, value) { if (failWrite) throw new Error('QuotaExceededError'); values.set(key, value) },
  }
  const repository = () => new LocalStorageModuleRepository({ storage, now: () => time,
    createId: () => `00000000-0000-4000-8000-${String(++sequence).padStart(12, '0')}` })
  return { values, repository, setTime(value: string) { time = value },
    failWrite() { failWrite = true }, failRead() { failRead = true } }
}

describe('LocalStorageModuleRepository', () => {
  it('liefert leere Daten ohne Schreibvorgang', async () => {
    const context = setup()
    assert.deepEqual(await context.repository().list(), [])
    assert.equal(await context.repository().getById('unbekannt'), null)
    assert.equal(context.values.has(MODULE_STORAGE_KEY), false)
  })

  it('erstellt, liest, bearbeitet und löscht über neue Repository-Instanzen', async () => {
    const context = setup()
    const created = await context.repository().create({ ...input, name: ' Mathematik ' })
    assert.equal(created.id, firstId)
    assert.equal(created.name, 'Mathematik')
    assert.equal(created.createdAt, '2026-11-09T12:00:00.000Z')
    assert.deepEqual(await context.repository().getById(created.id), created)
    context.setTime('2026-11-10T12:00:00.000Z')
    const updated = await context.repository().update(created.id, { ...input, name: 'Physik', examDate: null })
    assert.equal(updated.id, created.id)
    assert.equal(updated.createdAt, created.createdAt)
    assert.equal(updated.updatedAt, '2026-11-10T12:00:00.000Z')
    assert.deepEqual(await context.repository().list(), [updated])
    assert.deepEqual(JSON.parse(context.values.get(MODULE_STORAGE_KEY)!), { version: 1, modules: [updated] })
    await context.repository().remove(created.id)
    assert.deepEqual(await context.repository().list(), [])
    assert.equal(context.values.get('focus-theme'), 'dark')
  })

  it('erlaubt gleiche Namen mit unterschiedlichen IDs und liest vor jeder Änderung neu', async () => {
    const context = setup()
    const a = context.repository()
    const b = context.repository()
    const first = await a.create(input)
    const second = await b.create(input)
    assert.notEqual(first.id, second.id)
    const list = await a.list()
    list[0].name = 'Nur im Aufrufer verändert'
    assert.equal((await b.list())[0].name, input.name)
    await a.remove(first.id)
    assert.deepEqual(await b.list(), [second])
  })

  it('weist unbekannte IDs zurück und verändert keine Daten', async () => {
    const context = setup()
    await assert.rejects(context.repository().update('unbekannt', input), ModuleNotFoundError)
    await assert.rejects(context.repository().remove('unbekannt'), ModuleNotFoundError)
    assert.equal(context.values.has(MODULE_STORAGE_KEY), false)
  })

  it('validiert vor dem Schreiben und speichert nur Modulattribute', async () => {
    const context = setup()
    await assert.rejects(context.repository().create({ ...input, creditPoints: NaN }), ModuleValidationError)
    assert.equal(context.values.has(MODULE_STORAGE_KEY), false)
    await context.repository().create({ ...input, password: 'secret', email: 'private@example.org' } as ModuleInput)
    const before = context.values.get(MODULE_STORAGE_KEY)
    assert.equal(before!.includes('secret'), false)
    assert.equal(before!.includes('private@example.org'), false)
    await assert.rejects(context.repository().update(firstId, { ...input, name: '' }), ModuleValidationError)
    assert.equal(context.values.get(MODULE_STORAGE_KEY), before)
  })

  it('überschreibt beschädigte, ungültige oder unbekannt versionierte Daten niemals', async () => {
    const context = setup()
    const valid = await context.repository().create(input)
    for (const raw of ['{', 'null', '[]', '{}', JSON.stringify({ version: 2, modules: [] }),
      JSON.stringify({ version: 1, modules: {} }),
      JSON.stringify({ version: 1, modules: [{ ...valid, creditPoints: -1 }] }),
      JSON.stringify({ version: 1, modules: [valid, valid] })]) {
      context.values.set(MODULE_STORAGE_KEY, raw)
      await assert.rejects(context.repository().list(), ModuleStorageError)
      await assert.rejects(context.repository().getById(firstId), ModuleStorageError)
      await assert.rejects(context.repository().create(input), ModuleStorageError)
      await assert.rejects(context.repository().update(firstId, input), ModuleStorageError)
      await assert.rejects(context.repository().remove(firstId), ModuleStorageError)
      assert.equal(context.values.get(MODULE_STORAGE_KEY), raw)
    }
  })

  it('meldet fehlgeschlagene Schreibvorgänge für alle Änderungen ohne Datenverlust', async () => {
    const context = setup()
    await context.repository().create(input)
    const before = context.values.get(MODULE_STORAGE_KEY)
    context.failWrite()
    await assert.rejects(context.repository().create(input), ModuleStorageError)
    await assert.rejects(context.repository().update(firstId, { ...input, name: 'Physik' }), ModuleStorageError)
    await assert.rejects(context.repository().remove(firstId), ModuleStorageError)
    assert.equal(context.values.get(MODULE_STORAGE_KEY), before)
    assert.equal((await context.repository().list())[0].name, input.name)
  })

  it('meldet gesperrten Lesezugriff ohne Schreibversuch', async () => {
    const context = setup()
    context.failRead()
    await assert.rejects(context.repository().list(), ModuleStorageError)
    await assert.rejects(context.repository().create(input), ModuleStorageError)
    assert.equal(context.values.has(MODULE_STORAGE_KEY), false)
  })

  it('verhindert doppelte IDs und ungültige Zeitstempel ohne Überschreiben', async () => {
    const context = setup()
    await context.repository().create(input)
    const before = context.values.get(MODULE_STORAGE_KEY)
    const duplicate = new LocalStorageModuleRepository({ storage: {
      getItem: key => context.values.get(key) ?? null,
      setItem: (key, value) => { context.values.set(key, value) },
    }, createId: () => firstId })
    await assert.rejects(duplicate.create(input), /Modul-ID/)
    context.setTime('ungültig')
    await assert.rejects(context.repository().create(input), /Zeitstempel/)
    assert.equal(context.values.get(MODULE_STORAGE_KEY), before)
  })
})
