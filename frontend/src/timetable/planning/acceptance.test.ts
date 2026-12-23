import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { createPreview, editPreviewBlock, readPlanningSources } from './preview'
import { previewFixture } from './previewFixtures'
import { acceptPreview, type AcceptanceDataReader } from './acceptance'
import { id, block } from './engine/fixtures'
import { LEARNING_BLOCK_STORAGE_KEY, LocalStorageLearningBlockRepository, PlanAcceptanceConflictError } from '../learning-blocks/repository'
import { LearningBlockService } from '../learning-blocks/service'
import { LearningBlockStore } from '../learning-blocks/store'
import { MODULE_STORAGE_KEY } from '../../modules/localStorageModuleRepository'
import { PLANNING_STORAGE_KEY } from './localStoragePlanningRepository'
import { resetLanguageForTests } from '../../i18n/language'

beforeEach(() => resetLanguageForTests('de'))
afterEach(() => resetLanguageForTests('en'))

async function setup(existing = false) {
  const context = await previewFixture(false, existing)
  const preview = createPreview(context.sources, context.week, context.instant, 'plan/accept-1')
  return { ...context, preview, request: { preview, externalEpoch: 0 } }
}

describe('Sichere ausdrückliche Wochenplan-Übernahme', () => {
  it('übernimmt den gesamten gültigen bearbeiteten Plan mit genau einem Schreibvorgang und aktualisiert den gemeinsamen Store', async () => {
    const { sources, storage, data, preview, writes } = await setup()
    const first = preview.plan.blocks[0]
    const edited = editPreviewBlock(preview, first.proposalId, { ...first, date: '2026-11-13', startTime: '14:00', endTime: '15:00', goal: 'Kapitel 4' }, preview.sourceVersion, 0)
    const otherKeys = new Map([...data].filter(([key]) => key !== LEARNING_BLOCK_STORAGE_KEY))
    const promise = sources.blocks.acceptPlan({ preview: edited, externalEpoch: 0 })
    expect(sources.blocks.getSnapshot().isSaving).toBe(true)
    expect(sources.blocks.getSnapshot().blocks).toHaveLength(0)
    const result = await promise
    expect(result.blocks).toHaveLength(2)
    expect(result.alreadyAccepted).toBe(false)
    expect(result.receipt.requestFingerprint).toMatch(/^[a-f0-9]{64}$/)
    expect(result.blocks.find(block => block.goal === 'Kapitel 4')).toMatchObject({ date: '2026-11-13', source: 'planner', planId: preview.planId, proposalBlockId: first.proposalId })
    expect(sources.blocks.getSnapshot()).toMatchObject({ isSaving: false, blocks: result.blocks, error: null })
    expect(storage.setItem).toHaveBeenCalledTimes(1)
    expect(storage.setItem.mock.calls[0][0]).toBe(LEARNING_BLOCK_STORAGE_KEY)
    for (const spy of [writes.create, writes.update, writes.remove]) expect(spy).not.toHaveBeenCalled()
    expect(writes.accept).toHaveBeenCalledTimes(1)
    for (const [key, value] of otherKeys) expect(data.get(key)).toBe(value)
  })
  it('schützt vorhandene manuelle Blöcke und stellt übernommene Blöcke nach einem Neuladen wieder her', async () => {
    const { sources, storage, request } = await setup(true)
    const manual = structuredClone(sources.blocks.getSnapshot().blocks[0])
    const result = await sources.blocks.acceptPlan(request)
    expect(result.blocks).toHaveLength(2)
    expect(result.blocks.find(block => block.id === manual.id)).toEqual(manual)
    expect(await new LocalStorageLearningBlockRepository({ storage }).list()).toEqual(result.blocks)
  })
  it('bestätigt doppelte und gleichzeitig in derselben Warteschlange ausgelöste Übernahmen ohne Duplikate', async () => {
    const { sources, storage, request } = await setup()
    const first = sources.blocks.acceptPlan(request), second = sources.blocks.acceptPlan(request)
    const results = await Promise.all([first, second])
    expect(results[0].alreadyAccepted).toBe(false)
    expect(results[1].alreadyAccepted).toBe(true)
    expect(results[1].receipt).toEqual(results[0].receipt)
    expect(sources.blocks.getSnapshot().blocks).toHaveLength(2)
    expect(storage.setItem).toHaveBeenCalledTimes(1)
  })
  it('erkennt denselben Plan auch in zwei getrennten Services während asynchroner Prüfungen', async () => {
    const { storage, request, blockRepository, acceptanceReader, instant } = await setup()
    const options = { reader: acceptanceReader, now: () => instant }
    const results = await Promise.all([acceptPreview(blockRepository, request, options), acceptPreview(blockRepository, request, options)])
    expect(results.filter(result => !result.alreadyAccepted)).toHaveLength(1)
    expect(results[0].receipt).toEqual(results[1].receipt)
    expect(storage.setItem).toHaveBeenCalledTimes(1)
  })
  it('plant nach erfolgreicher Übernahme bereits gespeicherte Lernzeit nicht erneut ein', async () => {
    const { sources, request, week, instant, storage } = await setup()
    await sources.blocks.acceptPlan(request)
    storage.setItem.mockClear()
    const next = createPreview(sources, week, instant, 'plan/new')
    expect(next.plan.blocks).toEqual([])
    expect(next.plan.modules[0]).toMatchObject({ existingMinutes: 120, proposedMinutes: 0, unplannedMinutes: 0 })
    expect(storage.setItem).not.toHaveBeenCalled()
  })
  it('behält bei Quota-Fehlern Daten, Vorschlag und sichtbaren Zustand vollständig bei und unterstützt Wiederholung', async () => {
    const { sources, request, data, storage, preview } = await setup(true)
    const beforeData = new Map(data), beforeBlocks = sources.blocks.getSnapshot().blocks, beforePreview = structuredClone(preview)
    storage.setItem.mockImplementationOnce(() => { throw new Error('QuotaExceededError') })
    await expect(sources.blocks.acceptPlan(request)).rejects.toThrow(/gespeichert/)
    expect(data).toEqual(beforeData)
    expect(sources.blocks.getSnapshot()).toMatchObject({ blocks: beforeBlocks, isSaving: false, error: expect.any(Error) })
    expect(preview).toEqual(beforePreview)
    expect((await sources.blocks.acceptPlan(request)).alreadyAccepted).toBe(false)
    expect(sources.blocks.getSnapshot().blocks).toHaveLength(2)
  })
  it.each(['module-deleted', 'module-changed', 'new-block', 'profile', 'commitment'] as const)('liest aktuelle Daten statt alter Storewerte und verweigert veraltete Vorschläge: %s', async change => {
    const { sources, request, data, storage, moduleRepository, blockRepository, planningRepository } = await setup()
    if (change === 'module-deleted') await moduleRepository.remove(id(1))
    if (change === 'module-changed') await moduleRepository.update(id(1), { ...sources.modules.getSnapshot().modules[0], difficulty: 'hard' })
    if (change === 'new-block') await blockRepository.create({ moduleId: id(1), date: '2026-11-09', startTime: '09:00', endTime: '10:00', goal: '' })
    if (change === 'profile' || change === 'commitment') {
      const current = await planningRepository.load(), settings = structuredClone(current.settings)
      if (change === 'profile') settings.profile!.maxWeeklySelfStudyMinutes = 30
      else settings.commitments.push({ ...settings.commitments[0], id: id(51), startTime: '09:00', endTime: '10:00' })
      await planningRepository.save(settings, current.revision)
    }
    const before = new Map(data); storage.setItem.mockClear()
    expect(readPlanningSources(sources).sourceVersion).toBe(request.preview.sourceVersion)
    await expect(sources.blocks.acceptPlan(request)).rejects.toBeInstanceOf(PlanAcceptanceConflictError)
    expect(data).toEqual(before)
    expect(storage.setItem).not.toHaveBeenCalled()
  })
  it.each(['fixed', 'overlap', 'pause', 'module', 'outside', 'goal'] as const)('verweigert eine gesamte ungültige Übernahme ohne Teilbestand: %s', async invalid => {
    const { sources, request, storage, data } = await setup()
    const first = request.preview.plan.blocks[0], second = request.preview.plan.blocks[1]
    if (invalid === 'fixed') Object.assign(first, { date: '2026-11-09', startTime: '11:00', endTime: '12:00' })
    if (invalid === 'overlap') Object.assign(second, { date: first.date, startTime: first.startTime, endTime: first.endTime })
    if (invalid === 'pause') Object.assign(second, { date: first.date, startTime: '10:00', endTime: '11:00' })
    if (invalid === 'module') first.moduleId = id(999)
    if (invalid === 'outside') first.date = '2026-11-16'
    if (invalid === 'goal') first.goal = 'x'.repeat(301)
    const before = new Map(data)
    await expect(sources.blocks.acceptPlan(request)).rejects.toThrow()
    expect(data).toEqual(before)
    expect(storage.setItem).not.toHaveBeenCalled()
    expect(sources.blocks.getSnapshot().blocks).toHaveLength(0)
  })
  it('prüft Tages- und Wochenlimits erneut, auch wenn ein Vorschlag nachträglich manipuliert wurde', async () => {
    const { sources, week, instant, storage } = await setup()
    const document = sources.planning.getSnapshot().document!, settings = structuredClone(document.settings)
    settings.profile!.days.forEach(day => { day.maxSelfStudyMinutes = day.allowedWindows.length ? 60 : 0 })
    settings.profile!.maxWeeklySelfStudyMinutes = 120
    await sources.planning.save(settings, document.revision)
    const preview = createPreview(sources, week, instant, 'plan/limited')
    preview.plan.blocks.push({ ...preview.plan.blocks[0], proposalId: 'extra', startTime: '10:10', endTime: '10:35' })
    storage.setItem.mockClear()
    await expect(sources.blocks.acceptPlan({ preview, externalEpoch: 0 })).rejects.toThrow(/Tagesbudget|Wochenbudget/)
    expect(storage.setItem).not.toHaveBeenCalled()
  })
  it('prüft Pausen zu gespeicherten manuellen Blöcken erneut', async () => {
    const { sources, request, storage } = await setup(true)
    Object.assign(request.preview.plan.blocks[0], { date: '2026-11-09', startTime: '10:00', endTime: '11:00' })
    await expect(sources.blocks.acceptPlan(request)).rejects.toThrow(/Pausenabstand/)
    expect(storage.setItem).not.toHaveBeenCalled()
  })
  it('verweigert abgelaufene Startzeiten und einen neuen lokalen Planungstag', async () => {
    const { sources, request, storage, acceptanceClock } = await setup()
    acceptanceClock.instant = '2026-11-09T08:01:00.000Z'
    await expect(sources.blocks.acceptPlan(request)).rejects.toThrow(/Vergangenheit|begonnen/)
    acceptanceClock.instant = '2026-11-10T07:00:00.000Z'
    await expect(sources.blocks.acceptPlan(request)).rejects.toThrow(/Planungstag|Vergangenheit/)
    expect(storage.setItem).not.toHaveBeenCalled()
  })
  it.each([MODULE_STORAGE_KEY, LEARNING_BLOCK_STORAGE_KEY, PLANNING_STORAGE_KEY])('prüft Änderungen direkt vor dem letzten Commit erneut: %s', async key => {
    const { request, blockRepository, acceptanceReader, storage, data, instant } = await setup()
    const reader: AcceptanceDataReader = { read: async () => {
      const captured = await acceptanceReader.read()
      let checks = 0
      return { ...captured, assertUnchanged: () => {
        if (++checks === 3) {
          if (key === LEARNING_BLOCK_STORAGE_KEY) data.set(key, JSON.stringify({ version: 2, blocks: [block(900, { startTime: '15:00', endTime: '16:00' })], acceptedPlans: [] }))
          else { const raw = JSON.parse(data.get(key)!); if (key === MODULE_STORAGE_KEY) raw.modules[0].name = 'Parallel geändert'; else raw.revision++; data.set(key, JSON.stringify(raw)) }
        }
        captured.assertUnchanged()
      } }
    } }
    await expect(acceptPreview(blockRepository, request, { reader, now: () => instant })).rejects.toBeInstanceOf(PlanAcceptanceConflictError)
    expect(storage.setItem).not.toHaveBeenCalled()
    expect(data.get(key)).not.toBeUndefined()
  })
  it('prüft die Uhrzeit nach der letzten aufwendigen Validierung nochmals', async () => {
    const { request, blockRepository, acceptanceReader, storage, instant } = await setup()
    let calls = 0
    await expect(acceptPreview(blockRepository, request, { reader: acceptanceReader, now: () => ++calls >= 5 ? '2026-11-09T08:00:01.000Z' : instant })).rejects.toThrow(/begonnen/)
    expect(calls).toBeGreaterThanOrEqual(5)
    expect(storage.setItem).not.toHaveBeenCalled()
  })
  it('erhält Herkunftsmetadaten bei manueller Bearbeitung und wiederholt auch nach Löschen ohne Wiederherstellung', async () => {
    const { sources, request, storage, acceptanceClock } = await setup()
    const result = await sources.blocks.acceptPlan(request), accepted = result.blocks[0]
    const edited = await sources.blocks.update(accepted.id, { ...accepted, date: '2026-11-13', goal: 'Später manuell bearbeitet' })
    expect(edited).toMatchObject({ source: 'planner', planId: request.preview.planId, acceptedAt: accepted.createdAt, goal: 'Später manuell bearbeitet' })
    await sources.blocks.remove(accepted.id)
    storage.setItem.mockClear(); acceptanceClock.instant = '2026-11-20T12:00:00.000Z'
    const retry = await sources.blocks.acceptPlan(request)
    expect(retry.alreadyAccepted).toBe(true)
    expect(retry.blocks).toHaveLength(1)
    expect(retry.blocks.some(block => block.id === accepted.id)).toBe(false)
    expect(storage.setItem).not.toHaveBeenCalled()
  })
  it('weist eine geänderte Anfrage unter einer schon übernommenen Plan-ID zurück', async () => {
    const { sources, request, storage } = await setup()
    await sources.blocks.acceptPlan(request)
    request.preview.plan.blocks[0].goal = 'Anderer Inhalt'
    storage.setItem.mockClear()
    await expect(sources.blocks.acceptPlan(request)).rejects.toThrow(/anderem Inhalt/)
    expect(storage.setItem).not.toHaveBeenCalled()
  })
  it('übernimmt direkt aus V1 ohne zusätzliche Migrationsschreiboperation und erhält Altwerte exakt', async () => {
    const { sources, data, storage, week, instant } = await setup()
    const { source: _source, ...legacy } = block()
    data.set(LEARNING_BLOCK_STORAGE_KEY, JSON.stringify({ version: 1, blocks: [legacy] }))
    await sources.blocks.reload()
    const preview = createPreview(sources, week, instant, 'plan/v1')
    await sources.blocks.acceptPlan({ preview, externalEpoch: 0 })
    expect(storage.setItem).toHaveBeenCalledTimes(1)
    const state = JSON.parse(data.get(LEARNING_BLOCK_STORAGE_KEY)!)
    expect(state.version).toBe(3)
    expect(state.blocks.find((entry: { id: string }) => entry.id === legacy.id)).toEqual({ ...legacy, source: 'manual' })
    expect(state.acceptedPlans).toHaveLength(1)
  })
  it('fängt beschädigte Quellen und externe Invalidierung ab, ohne Daten zu überschreiben', async () => {
    const { sources, request, storage, data } = await setup()
    await expect(sources.blocks.acceptPlan({ ...request, externalEpoch: 1 })).rejects.toThrow(/veraltet/)
    data.set(PLANNING_STORAGE_KEY, '{')
    await expect(sources.blocks.acceptPlan(request)).rejects.toThrow(/gelesen/)
    expect(data.get(PLANNING_STORAGE_KEY)).toBe('{')
    expect(storage.setItem).not.toHaveBeenCalled()
  })
  it('stellt auch einen neuen Store nach einer Annahme wieder her und kann die Quittung erneut verwenden', async () => {
    const { sources, request, blockRepository, acceptanceReader, instant, storage } = await setup()
    await sources.blocks.acceptPlan(request)
    const newStore = new LearningBlockStore(new LearningBlockService(blockRepository, () => false, { reader: acceptanceReader, now: () => instant }))
    await newStore.ensureLoaded(); storage.setItem.mockClear()
    expect((await newStore.acceptPlan(request)).alreadyAccepted).toBe(true)
    expect(newStore.getSnapshot().blocks).toHaveLength(2)
    expect(storage.setItem).not.toHaveBeenCalled()
  })
  it('erfasst die Annahmeanfrage vor dem Warten in der Store-Warteschlange als eigene Kopie', async () => {
    const { sources, request } = await setup()
    const originalGoal = request.preview.plan.blocks[0].goal
    const pending = sources.blocks.acceptPlan(request)
    request.preview.plan.blocks[0].goal = 'Während der Speicherung geändert'
    const result = await pending
    expect(result.blocks.some(block => block.goal === 'Während der Speicherung geändert')).toBe(false)
    expect(result.blocks.some(block => block.goal === originalGoal)).toBe(true)
  })
  it('beachtet eine zuvor in derselben Store-Warteschlange angelegte manuelle Reservierung', async () => {
    const { sources, request } = await setup()
    const manual = sources.blocks.create({ moduleId: id(1), date: '2026-11-09', startTime: '09:00', endTime: '10:00', goal: 'Hat Vorrang' })
    const acceptance = sources.blocks.acceptPlan(request)
    await manual
    await expect(acceptance).rejects.toBeInstanceOf(PlanAcceptanceConflictError)
    expect(sources.blocks.getSnapshot().blocks).toHaveLength(1)
    expect(sources.blocks.getSnapshot().blocks[0]).toMatchObject({ source: 'manual', goal: 'Hat Vorrang' })
  })
})
