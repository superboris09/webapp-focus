import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { LocalStoragePlanningRepository, PLANNING_STORAGE_KEY } from './localStoragePlanningRepository'
import { PlanningService } from './service'
import { PlanningRevisionConflictError } from './repository'
import { PlanningValidationError } from './validation'
import { absenceId, memoryStorage, moduleId, settings, timestamp } from './testFixtures'
import { resetLanguageForTests } from '../../i18n/language'

beforeEach(() => resetLanguageForTests('de'))
afterEach(() => resetLanguageForTests('en'))

function setup() {
  const memory = memoryStorage()
  const repository = new LocalStoragePlanningRepository({ storage: memory.storage, now: () => timestamp })
  const moduleExists = vi.fn<(id: string) => Promise<boolean>>().mockResolvedValue(true)
  return { memory, repository, moduleExists, service: new PlanningService(repository, moduleExists) }
}

describe('Planungs-Service und Modulreferenzen', () => {
  it('validiert Eingaben, prüft neue Modulreferenzen und speichert normalisiert', async () => {
    const { service, moduleExists, memory } = setup()
    const input = settings()
    input.commitments[0].title = ' Vorlesung '
    expect((await service.save(input, 0)).settings).toEqual(settings())
    expect(moduleExists).toHaveBeenCalledExactlyOnceWith(moduleId)
    expect((await service.load()).revision).toBe(1)
    await expect(service.save({ ...input, moduleDemands: [{}] }, 1)).rejects.toBeInstanceOf(PlanningValidationError)
    expect(memory.writes).toBe(1)
  })

  it('verhindert neue Bedarfe und Verpflichtungen für nicht vorhandene Module', async () => {
    const { service, moduleExists, memory } = setup()
    moduleExists.mockResolvedValue(false)
    await expect(service.save(settings(), 0)).rejects.toThrow(/existiert nicht/)
    const input = settings()
    input.moduleDemands = []
    await expect(service.save(input, 0)).rejects.toThrow(/existiert nicht/)
    expect(memory.writes).toBe(0)
  })

  it('erhält nach Modullöschung bestehende Referenzen und lässt sie entfernen', async () => {
    const { service, moduleExists } = setup()
    await service.save(settings(), 0)
    moduleExists.mockResolvedValue(false)
    const input = settings()
    input.moduleDemands[0].weeklyTargetMinutes = 240
    input.commitments[0].title = 'Bestehende Verpflichtung'
    expect((await service.save(input, 1)).settings).toEqual(input)
    input.moduleDemands = []
    input.commitments[0].moduleId = null
    expect((await service.save(input, 2)).settings).toEqual(input)
  })

  it('verhindert das Übertragen einer verwaisten Referenz auf eine neue Verpflichtung', async () => {
    const { service, moduleExists } = setup()
    await service.save(settings(), 0)
    moduleExists.mockResolvedValue(false)
    const input = settings()
    input.commitments.push({ ...input.commitments[0], id: absenceId })
    await expect(service.save(input, 1)).rejects.toThrow(/existiert nicht/)
    expect((await service.load()).revision).toBe(1)
  })

  it('weist veraltete Revisionen zurück und propagiert Fehler der Modulauflösung ohne Schreiben', async () => {
    const { service, memory, moduleExists } = setup()
    await expect(service.save(settings(), 1)).rejects.toBeInstanceOf(PlanningRevisionConflictError)
    moduleExists.mockRejectedValue(new Error('Module nicht geladen'))
    await expect(service.save(settings(), 0)).rejects.toThrow('Module nicht geladen')
    expect(memory.data.has(PLANNING_STORAGE_KEY)).toBe(false)
  })

  it('prüft die Revision nach asynchroner Modulauflösung erneut im Repository', async () => {
    const { service, repository, moduleExists } = setup()
    moduleExists.mockImplementation(async () => {
      await repository.save(settings(), 0)
      return true
    })
    await expect(service.save(settings(), 0)).rejects.toBeInstanceOf(PlanningRevisionConflictError)
    expect((await repository.load()).revision).toBe(1)
  })
})
