import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { LocalStoragePlanningRepository, PLANNING_STORAGE_KEY } from './localStoragePlanningRepository'
import { PlanningRevisionConflictError, PlanningStorageError } from './repository'
import { emptyPlanningSettings } from './types'
import { memoryStorage, settings, timestamp } from './testFixtures'
import { resetLanguageForTests } from '../../i18n/language'

beforeEach(() => resetLanguageForTests('de'))
afterEach(() => resetLanguageForTests('en'))

function setup() {
  const memory = memoryStorage()
  return { ...memory, memory, repository: new LocalStoragePlanningRepository({ storage: memory.storage, now: () => timestamp }) }
}

describe('Versionierte Speicherung der Planungsgrundlagen', () => {
  it('liefert ohne gespeicherte Daten einen neuen leeren Zustand und schreibt beim Laden nicht', async () => {
    const { repository, memory } = setup()
    expect(await repository.load()).toEqual({ revision: 0, updatedAt: null, settings: emptyPlanningSettings() })
    expect(memory.writes).toBe(0)
    expect(memory.data.has(PLANNING_STORAGE_KEY)).toBe(false)
  })

  it('stellt alle Angaben mit einer neuen Repository-Instanz wieder her und schützt bestehende Schlüssel', async () => {
    const { repository, memory } = setup()
    const saved = await repository.save(settings(), 0)
    expect(saved).toEqual({ revision: 1, updatedAt: timestamp, settings: settings() })
    expect(JSON.parse(memory.data.get(PLANNING_STORAGE_KEY)!)).toEqual({ version: 1, ...saved })
    const reloaded = new LocalStoragePlanningRepository({ storage: memory.storage })
    expect(await reloaded.load()).toEqual(saved)
    expect(memory.data.get('focus.demo.modules')).toBe('unveränderte Moduldaten')
    expect(memory.data.get('focus.demo.learningBlocks')).toBe('unveränderte Lernblöcke')
    expect(memory.data.size).toBe(3)
    expect(memory.writes).toBe(1)
    saved.settings.absences.length = 0
    expect((await repository.load()).settings.absences).toHaveLength(1)
  })

  it('aktualisiert den vollständigen Snapshot mit monotoner Revision und Zeitstempel', async () => {
    const { repository, memory } = setup()
    await repository.save(settings(), 0)
    const earlierClock = new LocalStoragePlanningRepository({ storage: memory.storage, now: () => '2026-11-10T00:00:00.000Z' })
    const result = await earlierClock.save(emptyPlanningSettings(), 1)
    expect(result).toEqual({ revision: 2, updatedAt: timestamp, settings: emptyPlanningSettings() })
    expect(memory.writes).toBe(2)
  })

  it.each([
    '{', 'null', '[]',
    JSON.stringify({ version: 2, revision: 1, updatedAt: timestamp, settings: settings() }),
    JSON.stringify({ version: 1, revision: 0, updatedAt: timestamp, settings: settings() }),
    JSON.stringify({ version: 1, revision: 1.5, updatedAt: timestamp, settings: settings() }),
    JSON.stringify({ version: 1, revision: 1, updatedAt: 'invalid', settings: settings() }),
    JSON.stringify({ version: 1, revision: 1, updatedAt: timestamp, settings: {} }),
    JSON.stringify({ version: 1, revision: 1, updatedAt: timestamp, settings: { ...settings(), commitments: [settings().commitments[0], settings().commitments[0]] } }),
    JSON.stringify({ version: 1, revision: 1, updatedAt: timestamp, settings: { ...settings(), profile: { ...settings().profile, timeZone: 'Invalid' } } }),
  ])('überschreibt beschädigte oder unbekannte Daten nicht (%#)', async raw => {
    const { repository, memory } = setup()
    memory.data.set(PLANNING_STORAGE_KEY, raw)
    await expect(repository.load()).rejects.toBeInstanceOf(PlanningStorageError)
    await expect(repository.save(settings(), 0)).rejects.toBeInstanceOf(PlanningStorageError)
    expect(memory.data.get(PLANNING_STORAGE_KEY)).toBe(raw)
    expect(memory.writes).toBe(0)
  })

  it('weist ungültige Eingaben vor dem Schreiben zurück', async () => {
    const { repository, memory } = setup()
    const input = settings()
    input.absences[0].endDate = '2020-01-01'
    await expect(repository.save(input, 0)).rejects.toThrow(/Beginn/)
    expect(memory.writes).toBe(0)
  })

  it('meldet fehlenden Speicherzugriff ohne Datenverlust', async () => {
    const { repository, memory } = setup()
    await repository.save(settings(), 0)
    const raw = memory.data.get(PLANNING_STORAGE_KEY)
    memory.failReads(true)
    await expect(repository.load()).rejects.toBeInstanceOf(PlanningStorageError)
    await expect(repository.save(settings(), 1)).rejects.toBeInstanceOf(PlanningStorageError)
    expect(memory.data.get(PLANNING_STORAGE_KEY)).toBe(raw)
    memory.failReads(false)
    memory.failWrites(true)
    await expect(repository.save(emptyPlanningSettings(), 1)).rejects.toBeInstanceOf(PlanningStorageError)
    expect(memory.data.get(PLANNING_STORAGE_KEY)).toBe(raw)
    memory.failWrites(false)
    expect((await repository.save(emptyPlanningSettings(), 1)).revision).toBe(2)
  })

  it('verhindert das Überschreiben einer inzwischen gespeicherten Revision', async () => {
    const { repository, memory } = setup()
    const second = new LocalStoragePlanningRepository({ storage: memory.storage })
    await repository.save(settings(), 0)
    await expect(second.save(emptyPlanningSettings(), 0)).rejects.toBeInstanceOf(PlanningRevisionConflictError)
    await expect(repository.save(emptyPlanningSettings(), NaN)).rejects.toBeInstanceOf(PlanningRevisionConflictError)
    expect((await repository.load()).settings).toEqual(settings())
    expect(memory.writes).toBe(1)
  })

  it('überschreibt auch nach erfolgreichem Laden zwischenzeitlich beschädigte Daten nicht', async () => {
    const { repository, memory } = setup()
    await repository.load()
    memory.data.set(PLANNING_STORAGE_KEY, '{')
    await expect(repository.save(settings(), 0)).rejects.toBeInstanceOf(PlanningStorageError)
    expect(memory.data.get(PLANNING_STORAGE_KEY)).toBe('{')
  })

  it('verhindert ungültige Schreibzeitstempel und Revisionsüberlauf', async () => {
    const { repository, memory } = setup()
    const invalidClock = new LocalStoragePlanningRepository({ storage: memory.storage, now: () => 'invalid' })
    await expect(invalidClock.save(settings(), 0)).rejects.toBeInstanceOf(PlanningStorageError)
    memory.data.set(PLANNING_STORAGE_KEY, JSON.stringify({ version: 1, revision: Number.MAX_SAFE_INTEGER, updatedAt: timestamp, settings: settings() }))
    await expect(repository.save(settings(), Number.MAX_SAFE_INTEGER)).rejects.toBeInstanceOf(PlanningStorageError)
    expect(memory.writes).toBe(0)
  })
})
