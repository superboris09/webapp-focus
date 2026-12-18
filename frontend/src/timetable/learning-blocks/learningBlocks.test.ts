import { execFileSync } from 'node:child_process'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { addDays, localDate, weekDays, weekNumber, weekStart } from './calendar'
import { assertNoOverlap, LearningBlockConflictError, LearningBlockValidationError, normalizeBlock, parseBlock } from './validation'
import { LEARNING_BLOCK_STORAGE_KEY, LearningBlockNotFoundError, LearningBlockStorageError, LocalStorageLearningBlockRepository } from './repository'
import { LearningBlockService } from './service'
import { LearningBlockStore } from './store'
import { blockModuleName, blocksForWeek } from './selectors'
import type { LearningBlockInput } from './types'
import { deleteLearningBlockWithConfirmation } from './deletion'

const moduleId = '00000000-0000-4000-8000-000000000001'
const otherModuleId = '00000000-0000-4000-8000-000000000002'
const input: LearningBlockInput = { moduleId, date: '2027-03-25', startTime: '09:00', endTime: '11:00', goal: 'Übung 5' }

function setup() {
  const data = new Map<string, string>([['focus.demo.modules', 'Bestehende Moduldaten']])
  const moduleIds = new Set([moduleId, otherModuleId])
  let writesFail = false
  let readsFail = false
  let sequence = 10
  const storage = {
    getItem: (key: string) => { if (readsFail) throw new Error('SecurityError'); return data.get(key) ?? null },
    setItem: (key: string, value: string) => { if (writesFail) throw new Error('QuotaExceededError'); data.set(key, value) },
  }
  const repository = new LocalStorageLearningBlockRepository({ storage, createId: () => `00000000-0000-4000-8000-${String(sequence++).padStart(12, '0')}`,
    now: () => '2026-11-10T12:00:00.000Z' })
  const service = new LearningBlockService(repository, id => moduleIds.has(id))
  const store = new LearningBlockStore(service)
  return { data, storage, repository, service, store, moduleIds,
    failWrites: (fail: boolean) => { writesFail = fail }, failReads: () => { readsFail = true } }
}

afterEach(() => vi.restoreAllMocks())

describe('Kalendertage und ISO-Wochen', () => {
  it('zeigt Montag bis Sonntag und ordnet den Sonntag der richtigen Woche zu', () => {
    expect(weekDays('2027-03-28')).toEqual(['2027-03-22', '2027-03-23', '2027-03-24', '2027-03-25', '2027-03-26', '2027-03-27', '2027-03-28'])
    expect(weekStart('2027-03-22')).toBe('2027-03-22')
  })
  it('wechselt über Jahres- und Schaltjahrgrenzen', () => {
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
    expect(addDays('2028-02-29', 1)).toBe('2028-03-01')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(weekStart('2027-01-01')).toBe('2026-12-28')
    expect(weekNumber('2027-01-01')).toEqual({ year: 2026, week: 53 })
    expect(weekNumber('2027-01-04')).toEqual({ year: 2027, week: 1 })
  })
  it('weist ungültige Kalenderwerte zurück', () => {
    for (const date of ['2027-02-29', '2027-13-01', '2027-2-01', '', '2027-03-25T00:00:00Z']) expect(() => weekDays(date)).toThrow()
    expect(() => addDays('2027-03-25', 0.5)).toThrow()
    expect(localDate(new Date(2027, 2, 25, 23))).toBe('2027-03-25')
  })
  it('behält lokale Tage und Wochen trotz Zeitzonen und Sommerzeit bei', () => {
    const file = new URL('./calendar.ts', import.meta.url).href
    for (const [zone, instant, expected] of [
      ['Europe/Berlin', '2027-03-27T23:30:00Z', '2027-03-28'],
      ['America/Los_Angeles', '2027-03-28T01:00:00Z', '2027-03-27'],
      ['Pacific/Kiritimati', '2027-03-27T12:30:00Z', '2027-03-28'],
    ]) {
      const source = `import {localDate, weekDays, addDays} from ${JSON.stringify(file)}; console.log(JSON.stringify([localDate(new Date(${JSON.stringify(instant)})), weekDays('2027-03-28').length, addDays('2027-10-31',1)]));`
      const result = execFileSync(process.execPath, ['--input-type=module', '-e', source], { env: { ...process.env, TZ: zone }, encoding: 'utf8' })
      expect(JSON.parse(result)).toEqual([expected, 7, '2027-11-01'])
    }
  })
})

describe('Lernblockvalidierung und Überschneidungen', () => {
  it('nennt bei 11:00–13:00 den tatsächlich vorhandenen Block von 10:00 bis 12:00', async () => {
    const { store, data } = setup()
    await store.ensureLoaded()
    const existing = await store.create({ ...input, startTime: '10:00', endTime: '12:00' })
    const raw = data.get(LEARNING_BLOCK_STORAGE_KEY)
    await expect(store.create({ ...input, startTime: '11:00', endTime: '13:00' })).rejects.toBeInstanceOf(LearningBlockConflictError)
    const error = store.getSnapshot().error as LearningBlockConflictError
    expect(error.conflict).toEqual({ id: existing.id, date: input.date, startTime: '10:00', endTime: '12:00' })
    expect(error.message).toContain('von 10:00 bis 12:00 Uhr')
    expect(error.fields.startTime).toBe(error.message)
    expect(error.message).not.toContain('13:00')
    expect(data.get(LEARNING_BLOCK_STORAGE_KEY)).toBe(raw)
  })
  it('nennt beim Bearbeiten den anderen Block statt den bearbeiteten Block', async () => {
    const { service } = setup()
    const existing = await service.create({ ...input, startTime: '10:00', endTime: '12:00' })
    const edited = await service.create({ ...input, startTime: '13:00', endTime: '14:00' })
    await expect(service.update(edited.id, { ...input, startTime: '11:00', endTime: '13:00' })).rejects.toMatchObject({
      conflict: { id: existing.id, startTime: '10:00', endTime: '12:00' },
      message: expect.stringContaining('von 10:00 bis 12:00 Uhr'),
    })
  })
  it('normalisiert optionale Ziele und entfernt fremde Felder', () => {
    expect(normalizeBlock({ ...input, goal: ' Übung 5 ', password: 'nicht speichern' })).toEqual(input)
    expect(normalizeBlock({ ...input, goal: undefined }).goal).toBe('')
    expect(normalizeBlock({ ...input, startTime: '00:00', endTime: '23:59' }).endTime).toBe('23:59')
  })
  it('weist ungültige, leere und überlange Eingaben zurück', () => {
    for (const patch of [{ moduleId: '' }, { moduleId: 'fake' }, { date: '2027-02-29' }, { startTime: '' },
      { startTime: '9:00' }, { startTime: '24:00' }, { endTime: '10:60' }, { endTime: '09:00' },
      { endTime: '08:00' }, { endTime: '00:00' }, { goal: 'x'.repeat(301) }, { goal: null }]) {
      expect(() => normalizeBlock({ ...input, ...patch })).toThrow(LearningBlockValidationError)
    }
    for (const value of [null, undefined, {}, []]) expect(() => normalizeBlock(value)).toThrow(LearningBlockValidationError)
  })
  it('verhindert Speichern von Tagen außerhalb einer vollständig darstellbaren Woche', () => {
    expect(() => normalizeBlock({ ...input, date: '9999-12-31' })).toThrow(LearningBlockValidationError)
    expect(normalizeBlock({ ...input, date: '0001-01-01' }).date).toBe('0001-01-01')
  })
  it('verhindert jede Überlappung auch zwischen verschiedenen Modulen', async () => {
    const { service } = setup()
    await service.create(input)
    for (const [startTime, endTime] of [['09:00', '11:00'], ['08:00', '10:00'], ['10:00', '12:00'], ['09:30', '10:00'], ['08:00', '12:00']]) {
      await expect(service.create({ ...input, moduleId: otherModuleId, startTime, endTime })).rejects.toThrow(LearningBlockValidationError)
    }
  })
  it('erlaubt angrenzende Blöcke, andere Tage und Bearbeitung ohne Selbstkonflikt', async () => {
    const { service } = setup()
    const block = await service.create(input)
    await expect(service.update(block.id, { ...input, goal: 'Neu' })).resolves.toMatchObject({ id: block.id, goal: 'Neu' })
    await expect(service.create({ ...input, startTime: '11:00', endTime: '12:00' })).resolves.toBeDefined()
    await expect(service.create({ ...input, startTime: '08:00', endTime: '09:00' })).resolves.toBeDefined()
    await expect(service.create({ ...input, date: '2027-03-26' })).resolves.toBeDefined()
    await expect(service.update(block.id, { ...input, endTime: '11:01' })).rejects.toThrow(LearningBlockValidationError)
  })
})

describe('Lernblockspeicher und Modulreferenzen', () => {
  it('erstellt, liest, bearbeitet und löscht dauerhaft ohne den Modulschlüssel zu verändern', async () => {
    const { repository, service, storage, data } = setup()
    expect(await repository.list()).toEqual([])
    const block = await service.create(input)
    expect(block.id).toMatch(/^[0-9a-f-]{36}$/)
    expect(block.createdAt).toBe('2026-11-10T12:00:00.000Z')
    const fresh = new LocalStorageLearningBlockRepository({ storage, now: () => '2026-11-11T12:00:00.000Z' })
    expect(await fresh.list()).toEqual([block])
    const updated = await fresh.update(block.id, { ...input, date: '2027-03-26', goal: 'Anderes Ziel' })
    expect(updated).toMatchObject({ id: block.id, createdAt: block.createdAt, updatedAt: '2026-11-11T12:00:00.000Z' })
    expect(JSON.parse(data.get(LEARNING_BLOCK_STORAGE_KEY)!)).toEqual({ version: 3, revision: 2, updatedAt: updated.updatedAt,
      blocks: [updated], archivedBlocks: [], acceptedPlans: [], sessions: [], sessionReceipts: [], sessionHistory: [], weeklyGoalSnapshots: [] })
    await fresh.remove(block.id)
    expect(await new LocalStorageLearningBlockRepository({ storage }).list()).toEqual([])
    expect(data.get('focus.demo.modules')).toBe('Bestehende Moduldaten')
  })
  it('verhindert neue Referenzen auf fehlende Module', async () => {
    const { service, moduleIds, repository } = setup()
    moduleIds.clear()
    await expect(service.create(input)).rejects.toThrow(LearningBlockValidationError)
    expect(await repository.list()).toEqual([])
  })
  it('behält verwaiste Blöcke und erlaubt Bearbeiten, Neuzuordnung und Entfernen', async () => {
    const { service, moduleIds } = setup()
    const block = await service.create(input)
    moduleIds.delete(moduleId)
    expect(await service.list()).toEqual([block])
    expect(blockModuleName(block, [])).toBe('Gelöschtes Modul')
    await expect(service.update(block.id, { ...input, goal: 'Bleibt bearbeitbar' })).resolves.toMatchObject({ moduleId })
    await expect(service.update(block.id, { ...input, moduleId: '00000000-0000-4000-8000-000000000099' })).rejects.toThrow()
    await expect(service.update(block.id, { ...input, moduleId: otherModuleId })).resolves.toMatchObject({ moduleId: otherModuleId })
    await service.remove(block.id)
    expect(await service.list()).toEqual([])
  })
  it('filtert und sortiert eine Woche ohne die Quelldaten zu verändern', async () => {
    const { service } = setup()
    const a = await service.create({ ...input, date: '2027-03-28' })
    const b = await service.create({ ...input, date: '2027-03-22' })
    const c = await service.create({ ...input, date: '2027-03-29' })
    const source = [a, c, b]
    expect(blocksForWeek(source, '2027-03-25')).toEqual([b, a])
    expect(source).toEqual([a, c, b])
  })
  it('überschreibt beschädigte, doppelte, überlappende oder unbekannt versionierte Daten nicht', async () => {
    const { repository, data } = setup()
    const block = await repository.create(input)
    for (const raw of ['{', 'null', '{}', JSON.stringify({ version: 2, blocks: [] }), JSON.stringify({ version: 1, blocks: {} }),
      JSON.stringify({ version: 1, blocks: [{ ...block, startTime: '25:00' }] }),
      JSON.stringify({ version: 1, blocks: [{ ...block, createdAt: 'falsch' }] }),
      JSON.stringify({ version: 1, blocks: [block, block] }),
      JSON.stringify({ version: 1, blocks: [block, { ...block, id: otherModuleId }] })]) {
      data.set(LEARNING_BLOCK_STORAGE_KEY, raw)
      await expect(repository.list()).rejects.toThrow(LearningBlockStorageError)
      await expect(repository.create(input)).rejects.toThrow(LearningBlockStorageError)
      await expect(repository.update(block.id, input)).rejects.toThrow(LearningBlockStorageError)
      await expect(repository.remove(block.id)).rejects.toThrow(LearningBlockStorageError)
      expect(data.get(LEARNING_BLOCK_STORAGE_KEY)).toBe(raw)
    }
  })
  it('meldet Schreib- und Lesefehler und schützt vorhandene Daten', async () => {
    const { repository, data, failWrites, failReads } = setup()
    const block = await repository.create(input)
    const before = data.get(LEARNING_BLOCK_STORAGE_KEY)
    failWrites(true)
    await expect(repository.create({ ...input, date: '2027-03-26' })).rejects.toThrow(LearningBlockStorageError)
    await expect(repository.update(block.id, { ...input, goal: 'Neu' })).rejects.toThrow(LearningBlockStorageError)
    await expect(repository.remove(block.id)).rejects.toThrow(LearningBlockStorageError)
    expect(data.get(LEARNING_BLOCK_STORAGE_KEY)).toBe(before)
    failReads()
    await expect(repository.list()).rejects.toThrow(LearningBlockStorageError)
  })
  it('weist unbekannte IDs zurück und validiert gespeicherte Metadaten', async () => {
    const { repository, service } = setup()
    await expect(service.update(moduleId, input)).rejects.toThrow(LearningBlockNotFoundError)
    await expect(repository.remove(moduleId)).rejects.toThrow(LearningBlockNotFoundError)
    const block = await repository.create(input)
    expect(() => parseBlock({ ...block, updatedAt: '2026-11-09T12:00:00.000Z' })).toThrow()
    expect(() => parseBlock({ ...block, id: '' })).toThrow()
    expect(() => assertNoOverlap(input, [block])).toThrow()
  })
})

describe('Gemeinsamer Lernblockzustand', () => {
  it('verändert beim Abbrechen der Löschbestätigung weder Zustand noch gespeicherte Daten', async () => {
    const { store, data } = setup()
    await store.ensureLoaded()
    const block = await store.create(input)
    const snapshot = store.getSnapshot()
    const raw = data.get(LEARNING_BLOCK_STORAGE_KEY)
    const confirm = vi.fn(() => false)
    expect(await deleteLearningBlockWithConfirmation(block, 'Mathematik', store.remove, confirm)).toBe(false)
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('Mathematik'))
    expect(store.getSnapshot()).toBe(snapshot)
    expect(data.get(LEARNING_BLOCK_STORAGE_KEY)).toBe(raw)
    expect(await deleteLearningBlockWithConfirmation(block, 'Mathematik', store.remove, () => true)).toBe(true)
    expect(store.getSnapshot().blocks).toEqual([])
  })
  it('lädt nur einmal initial und lädt bei Bedarf erneut', async () => {
    const { store, repository } = setup()
    const read = vi.spyOn(repository, 'list')
    const first = store.ensureLoaded()
    expect(store.ensureLoaded()).toBe(first)
    expect(store.getSnapshot().isLoading).toBe(true)
    await first
    expect(read).toHaveBeenCalledTimes(1)
    await store.reload()
    expect(read).toHaveBeenCalledTimes(2)
    expect(store.getSnapshot()).toMatchObject({ hasLoaded: true, isLoading: false })
  })
  it('serialisiert parallele Änderungen und verhindert dabei Überschneidungen', async () => {
    const { store } = setup()
    await store.ensureLoaded()
    const first = store.create(input)
    const overlapping = store.create({ ...input, moduleId: otherModuleId })
    expect(store.getSnapshot().blocks).toEqual([])
    expect(store.getSnapshot().isSaving).toBe(true)
    await first
    await expect(overlapping).rejects.toThrow(LearningBlockValidationError)
    expect(store.getSnapshot().blocks).toHaveLength(1)
    expect(store.getSnapshot().isSaving).toBe(false)
    await store.create({ ...input, startTime: '11:00', endTime: '12:00' })
    expect(store.getSnapshot().blocks).toHaveLength(2)
    expect(store.getSnapshot().error).toBeNull()
  })
  it('behält den sichtbaren Zustand bei Fehlern und unterstützt erneutes Speichern und Löschen', async () => {
    const { store, failWrites } = setup()
    await store.ensureLoaded()
    const block = await store.create(input)
    failWrites(true)
    await expect(store.update(block.id, { ...input, goal: 'Neu' })).rejects.toThrow()
    expect(store.getSnapshot().blocks).toEqual([block])
    await expect(store.remove(block.id)).rejects.toThrow()
    expect(store.getSnapshot().blocks).toEqual([block])
    failWrites(false)
    await store.update(block.id, { ...input, goal: 'Neu' })
    expect(store.getSnapshot().blocks[0].goal).toBe('Neu')
    await store.remove(block.id)
    expect(store.getSnapshot().blocks).toEqual([])
  })
  it('behält Daten nach Ladefehlern und benachrichtigt alle Abonnenten', async () => {
    const { store, data } = setup()
    const subscriber = vi.fn()
    const unsubscribe = store.subscribe(subscriber)
    await store.ensureLoaded()
    const block = await store.create(input)
    data.set(LEARNING_BLOCK_STORAGE_KEY, '{')
    await expect(store.reload()).rejects.toThrow()
    expect(store.getSnapshot().blocks).toEqual([block])
    expect(store.getSnapshot().error).toBeInstanceOf(LearningBlockStorageError)
    expect(subscriber).toHaveBeenCalled()
    unsubscribe()
    const count = subscriber.mock.calls.length
    await expect(store.reload()).rejects.toThrow()
    expect(subscriber).toHaveBeenCalledTimes(count)
  })
})
