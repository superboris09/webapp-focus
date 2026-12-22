import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { LocalStoragePlanningRepository, PLANNING_STORAGE_KEY } from './localStoragePlanningRepository'
import { PlanningService } from './service'
import { PlanningStore } from './store'
import { PlanningRevisionConflictError } from './repository'
import { emptyPlanningSettings } from './types'
import { memoryStorage, settings, timestamp } from './testFixtures'
import { resetLanguageForTests } from '../../i18n/language'

beforeEach(() => resetLanguageForTests('de'))
afterEach(() => resetLanguageForTests('en'))

function setup() {
  const memory = memoryStorage()
  const service = new PlanningService(new LocalStoragePlanningRepository({ storage: memory.storage, now: () => timestamp }), () => true)
  return { memory, service, store: new PlanningStore(service) }
}

describe('Gemeinsamer Planungszustand', () => {
  it('lädt einmal initial, benachrichtigt Abonnenten und stellt Ladezustände bereit', async () => {
    const { store, service } = setup()
    const listener = vi.fn()
    const unsubscribe = store.subscribe(listener)
    const load = vi.spyOn(service, 'load')
    expect(store.getSnapshot()).toMatchObject({ document: null, hasLoaded: false, error: null })
    const first = store.ensureLoaded()
    expect(store.ensureLoaded()).toBe(first)
    expect(store.getSnapshot().isLoading).toBe(true)
    await first
    expect(load).toHaveBeenCalledTimes(1)
    expect(store.getSnapshot()).toMatchObject({ hasLoaded: true, isLoading: false, isSaving: false, document: { revision: 0 } })
    expect(listener).toHaveBeenCalled()
    unsubscribe()
    listener.mockClear()
    await store.reload()
    expect(listener).not.toHaveBeenCalled()
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('speichert, stellt nach Neuladen wieder her und schützt den Snapshot vor Mutation', async () => {
    const { store, service, memory } = setup()
    await store.ensureLoaded()
    const save = store.save(settings(), 0)
    expect(store.getSnapshot().isSaving).toBe(true)
    const document = await save
    expect(store.getSnapshot()).toMatchObject({ document, isSaving: false, error: null })
    expect(Object.isFrozen(store.getSnapshot())).toBe(true)
    expect(Object.isFrozen(document.settings.profile?.days[0].allowedWindows[0])).toBe(true)
    const next = new PlanningStore(service)
    await next.ensureLoaded()
    expect(next.getSnapshot().document).toEqual(document)
    expect(memory.data.get('focus.demo.modules')).toBe('unveränderte Moduldaten')
    expect(memory.data.get('focus.demo.learningBlocks')).toBe('unveränderte Lernblöcke')
  })

  it('behält den letzten Zustand bei Speicher- und Ladefehlern und erlaubt Wiederholung', async () => {
    const { store, memory } = setup()
    await store.ensureLoaded()
    const document = await store.save(settings(), 0)
    const raw = memory.data.get(PLANNING_STORAGE_KEY)
    memory.failWrites(true)
    await expect(store.save(emptyPlanningSettings(), 1)).rejects.toThrow(/gespeichert/)
    expect(store.getSnapshot()).toMatchObject({ document, hasLoaded: true, isSaving: false, error: expect.any(Error) })
    expect(memory.data.get(PLANNING_STORAGE_KEY)).toBe(raw)
    memory.failWrites(false)
    memory.failReads(true)
    await expect(store.reload()).rejects.toThrow(/gelesen/)
    expect(store.getSnapshot().document).toBe(document)
    memory.failReads(false)
    await store.save(emptyPlanningSettings(), 1)
    expect(store.getSnapshot()).toMatchObject({ document: { revision: 2 }, error: null })
  })

  it('verhindert einen irreführenden Leerzustand nach fehlgeschlagenem initialem Laden', async () => {
    const { store, memory } = setup()
    memory.failReads(true)
    await expect(store.ensureLoaded()).rejects.toThrow()
    expect(store.getSnapshot()).toMatchObject({ document: null, hasLoaded: false, isLoading: false, error: expect.any(Error) })
    memory.failReads(false)
    await store.ensureLoaded()
    expect(store.getSnapshot()).toMatchObject({ hasLoaded: true, error: null })
  })

  it('serialisiert Änderungen und verweigert konkurrierende Bearbeitungen derselben Ausgangsrevision', async () => {
    const { store } = setup()
    await store.ensureLoaded()
    const first = store.save(settings(), 0)
    const second = store.save(emptyPlanningSettings(), 0)
    await first
    await expect(second).rejects.toBeInstanceOf(PlanningRevisionConflictError)
    expect(store.getSnapshot()).toMatchObject({ document: { revision: 1, settings: settings() }, isSaving: false })
    await store.save(emptyPlanningSettings(), 1)
    expect(store.getSnapshot().document?.revision).toBe(2)
  })

  it('hält den Eingabesnapshot auch während einer Warteschlange stabil', async () => {
    const { store } = setup()
    const loading = store.ensureLoaded()
    const input = settings()
    const saving = store.save(input, 0)
    input.moduleDemands[0].weeklyTargetMinutes = 999
    await loading
    expect((await saving).settings.moduleDemands[0].weeklyTargetMinutes).toBe(180)
  })

  it('speichert vor dem Laden nicht und nimmt nach Fehlern weitere Operationen an', async () => {
    const { store, memory } = setup()
    await expect(store.save(settings(), 0)).rejects.toThrow(/vor dem Speichern laden/)
    expect(memory.writes).toBe(0)
    await store.ensureLoaded()
    await expect(store.save({ ...settings(), moduleDemands: [{}] }, 0)).rejects.toThrow()
    await expect(store.save(() => undefined, 0)).rejects.toThrow(/übernommen/)
    await store.save(settings(), 0)
    expect(store.getSnapshot()).toMatchObject({ document: { revision: 1 }, error: null, isSaving: false })
  })
})
