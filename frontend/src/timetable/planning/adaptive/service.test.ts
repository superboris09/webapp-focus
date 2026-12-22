import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { previewFixture } from '../previewFixtures'
import { canonical, createPreview, planningSourceVersion } from '../preview'
import { planAdaptiveWeek, editAdaptiveChange } from './engine'
import { applyReschedule, rescheduleExpired } from './service'
import type { ReschedulePreview } from './types'
import { id, block } from '../engine/fixtures'
import { LocalStorageLearningActivityRepository, LEARNING_ACTIVITY_STORAGE_KEY as key } from '../../learning-activity/LocalStorageLearningActivityRepository'
import { ActivityRevisionConflictError } from '../../learning-activity/errors'
import { LocalAcceptanceDataReader } from '../acceptance'
import { LocalStorageLearningBlockRepository } from '../../learning-blocks/repository'
import { LearningBlockStore } from '../../learning-blocks/store'
import { LearningBlockService } from '../../learning-blocks/service'
import { session, allocation } from '../../sessions/fixtures'
import { emptyActivityDocument } from '../../learning-activity/types'
import type { PlanningSettings } from '../types'
import { resetLanguageForTests } from '../../../i18n/language'

beforeEach(() => resetLanguageForTests('de'))
afterEach(() => resetLanguageForTests('en'))

async function setup() {
  const context = await previewFixture()
  const originalPreview = createPreview(context.sources, context.week, context.instant, 'seed/normal')
  const seed = await context.sources.blocks.acceptPlan({ preview: originalPreview, externalEpoch: 0 })
  const root = context.blockRepository.activityRepository, store = root.getStore()
  async function changeSettings(change: (settings: PlanningSettings) => void) {
    const current = await context.planningRepository.load(), settings = structuredClone(current.settings)
    change(settings)
    await context.sources.planning.save(settings, current.revision)
  }
  async function capture() {
    const activity = await root.load(), planning = await context.planningRepository.load(), modules = await context.moduleRepository.list()
    const plan = planAdaptiveWeek({ weekOf: context.week, planningInstant: context.acceptanceClock.instant, modules, existingBlocks: activity.blocks,
      settings: planning.settings, sessions: activity.sessions, lockedBlockIds: activity.lockedBlockIds ?? [] })
    return { ...plan, operationId: id(800), sourceVersion: planningSourceVersion(modules, activity.blocks, planning, activity.revision),
      activityRevision: activity.revision, activityVersion: canonical(activity), planningRevision: planning.revision, createdAt: context.acceptanceClock.instant, edited: false } satisfies ReschedulePreview
  }
  const options = { reader: context.acceptanceReader, now: () => context.acceptanceClock.instant }
  return { ...context, originalPreview, seed, root, store, changeSettings, capture, options }
}

describe('Atomic adaptive acceptance in the shared V3 document', () => {
  it('moves an automatic block with its ID, origin and goal intact using one complete write', async () => {
    const context = await setup(), first = context.seed.blocks[0]
    await context.changeSettings(settings => settings.absences.push({ id: id(60), title: 'Abwesend', startDate: first.date, endDate: first.date, window: null }))
    const preview = await context.capture(), before = await context.root.load()
    const others = new Map([...context.data].filter(([name]) => name !== key))
    context.storage.setItem.mockClear()
    expect(preview.changes.some(change => change.kind === 'move' && change.before.id === first.id)).toBe(true)
    await applyReschedule(context.store, preview, context.options)
    expect(context.storage.setItem).toHaveBeenCalledTimes(1)
    const restored = await new LocalStorageLearningActivityRepository({ storage: context.storage }).load()
    expect(restored.revision).toBe(before.revision + 1)
    expect(restored.blocks.find(block => block.id === first.id)).toMatchObject({ id: first.id, source: 'planner', createdAt: first.createdAt, goal: first.goal,
      planId: first.source === 'planner' ? first.planId : '', proposalBlockId: first.source === 'planner' ? first.proposalBlockId : '' })
    expect(restored.acceptedPlans).toEqual(before.acceptedPlans)
    expect(restored.sessions).toEqual(before.sessions)
    for (const [name, raw] of others) expect(context.data.get(name)).toBe(raw)
    expect(context.sources.blocks.getSnapshot().blocks).toEqual(restored.blocks)
  })
  it('archives removed blocks and preserves historical sessions and old plan acceptance idempotency', async () => {
    const context = await setup(), first = context.seed.blocks[0]
    const reported = session('completed')
    if (reported.kind !== 'planned') throw new Error('fixture')
    reported.createdAt = context.instant; reported.updatedAt = context.instant
    reported.planned = { blockId: first.id, moduleId: first.moduleId, date: first.date, startTime: first.startTime, endTime: first.endTime, goal: first.goal, timeZone: 'Europe/Berlin' }
    reported.allocations = [allocation(1, { date: '2026-11-08', minutes: 60 })]
    await context.root.recordSession({ commandId: reported.commandId, expectedRevision: 0, session: reported }, 1, { planningInstant: context.instant })
    await context.changeSettings(settings => { settings.moduleDemands[0].weeklyTargetMinutes = 0 })
    const before = await context.root.load(), preview = await context.capture()
    await applyReschedule(context.store, preview, context.options)
    const state = await context.root.load()
    expect(state.blocks.find(block => block.id === first.id)).toEqual(first)
    expect(state.archivedBlocks).toHaveLength(1)
    expect(state.sessions).toEqual(before.sessions)
    expect(state.sessionHistory).toEqual(before.sessionHistory)
    expect(state.sessionReceipts).toEqual(before.sessionReceipts)
    expect((await context.sources.blocks.acceptPlan({ preview: context.originalPreview, externalEpoch: 0 })).alreadyAccepted).toBe(true)
    expect((await context.root.load()).blocks).toEqual(state.blocks)
  })
  it('creates planner-origin additions and plan receipts alongside the operation receipt', async () => {
    const context = await setup()
    await context.changeSettings(settings => { settings.moduleDemands[0].weeklyTargetMinutes = 180 })
    const preview = await context.capture(), before = await context.root.load()
    await applyReschedule(context.store, preview, context.options)
    const state = await context.root.load()
    expect(state.blocks.length).toBeGreaterThan(before.blocks.length)
    expect(state.acceptedPlans).toHaveLength(before.acceptedPlans.length + 1)
    expect(state.rescheduleReceipts![0].addedBlockIds.length).toBeGreaterThan(0)
    expect(state.blocks.filter(block => state.rescheduleReceipts![0].addedBlockIds.includes(block.id)).every(block => block.source === 'planner')).toBe(true)
  })
  it('replays identical and concurrently queued operations without duplicates or resurrection after later deletion', async () => {
    const context = await setup()
    await context.changeSettings(settings => { settings.moduleDemands[0].weeklyTargetMinutes = 180 })
    const preview = await context.capture()
    context.storage.setItem.mockClear()
    const results = await Promise.all([applyReschedule(context.store, preview, context.options), applyReschedule(context.store, preview, context.options)])
    expect(results.map(result => result.alreadyApplied)).toEqual([false, true])
    expect(context.storage.setItem).toHaveBeenCalledTimes(1)
    await context.sources.blocks.remove(results[0].receipt.addedBlockIds[0])
    const before = context.data.get(key)
    context.acceptanceClock.instant = '2026-12-10T00:00:00.000Z'
    expect((await applyReschedule(context.store, preview, context.options)).alreadyApplied).toBe(true)
    expect(context.data.get(key)).toBe(before)
  })
  it('recognizes identical operations accepted by another queue during asynchronous reads', async () => {
    const context = await setup()
    await context.changeSettings(settings => { settings.moduleDemands[0].weeklyTargetMinutes = 180 })
    const preview = await context.capture()
    const other = new LocalStorageLearningActivityRepository({ storage: context.storage })
    let reads = 0, release!: () => void
    const gate = new Promise<void>(resolve => { release = resolve })
    const reader = { read: async () => {
      const value = await context.acceptanceReader.read()
      if (++reads === 2) release()
      await gate
      return value
    } }
    context.storage.setItem.mockClear()
    const results = await Promise.all([applyReschedule(context.store, preview, { ...context.options, reader }), applyReschedule(other.getStore(), preview, { ...context.options, reader })])
    expect(results.filter(result => !result.alreadyApplied)).toHaveLength(1)
    expect(results[0].receipt).toEqual(results[1].receipt)
    expect(context.storage.setItem).toHaveBeenCalledTimes(1)
    expect((await context.capture()).needsAttention).toBe(false)
  })
  it('rejects reused operation IDs with different contents', async () => {
    const context = await setup()
    await context.changeSettings(settings => { settings.moduleDemands[0].weeklyTargetMinutes = 180 })
    const preview = await context.capture()
    await applyReschedule(context.store, preview, context.options)
    const different = structuredClone(preview); different.edited = true
    await expect(applyReschedule(context.store, different, context.options)).rejects.toBeInstanceOf(ActivityRevisionConflictError)
  })
  it.each(['activity', 'module', 'settings', 'lock', 'content'] as const)('rejects stale %s revisions with no write', async kind => {
    const context = await setup()
    await context.changeSettings(settings => { settings.moduleDemands[0].weeklyTargetMinutes = 180 })
    const preview = await context.capture()
    if (kind === 'activity') await context.sources.blocks.create({ moduleId: id(1), date: '2026-11-13', startTime: '15:00', endTime: '16:00', goal: '' })
    if (kind === 'module') await context.moduleRepository.update(id(1), { ...context.sources.modules.getSnapshot().modules[0], name: 'Neuer Name' })
    if (kind === 'settings') await context.changeSettings(settings => { settings.profile!.minimumBreakMinutes = 20 })
    if (kind === 'lock') await context.store.setBlockProtection(context.seed.blocks[0].id, true, preview.activityRevision)
    if (kind === 'content') {
      const changed = JSON.parse(context.data.get(key)!); changed.lockedBlockIds = [context.seed.blocks[0].id]
      context.data.set(key, JSON.stringify(changed)) // A valid changed document with the same revision is still stale.
    }
    const before = new Map(context.data); context.storage.setItem.mockClear()
    await expect(applyReschedule(context.store, preview, context.options)).rejects.toBeInstanceOf(ActivityRevisionConflictError)
    expect(context.data).toEqual(before); expect(context.storage.setItem).not.toHaveBeenCalled()
  })
  it('retains source bytes, visible state, history and proposal on quota errors and supports retry', async () => {
    const context = await setup()
    await context.changeSettings(settings => { settings.moduleDemands[0].weeklyTargetMinutes = 180 })
    const preview = await context.capture(), proposalBefore = structuredClone(preview), before = new Map(context.data), visible = context.sources.blocks.getSnapshot().blocks
    context.storage.setItem.mockImplementationOnce(() => { throw new Error('QuotaExceededError') })
    await expect(applyReschedule(context.store, preview, context.options)).rejects.toThrow(/gespeichert/)
    expect(context.data).toEqual(before)
    expect(context.sources.blocks.getSnapshot()).toMatchObject({ blocks: visible, isSaving: false, error: expect.any(Error) })
    expect(preview).toEqual(proposalBefore)
    expect((await applyReschedule(context.store, preview, context.options)).alreadyApplied).toBe(false)
  })
  it('rechecks source bytes immediately before the write', async () => {
    const context = await setup()
    await context.changeSettings(settings => { settings.moduleDemands[0].weeklyTargetMinutes = 180 })
    const preview = await context.capture(), oldRoot = context.data.get(key)
    const reader = { read: async () => {
      const current = await new LocalAcceptanceDataReader(context.storage).read()
      return { ...current, assertUnchanged: () => { context.data.set('focus.demo.modules', '{'); current.assertUnchanged() } }
    } }
    context.storage.setItem.mockClear()
    await expect(applyReschedule(context.store, preview, { ...context.options, reader })).rejects.toThrow()
    expect(context.data.get(key)).toBe(oldRoot); expect(context.storage.setItem).not.toHaveBeenCalled()
  })
  it('rejects expiration at midnight, week rollover and a newly started affected block', async () => {
    const context = await setup()
    await context.changeSettings(settings => { settings.moduleDemands[0].weeklyTargetMinutes = 180 })
    const preview = await context.capture()
    const addition = preview.changes.find(change => change.kind === 'add')!
    if (addition.kind !== 'remove') addition.after = { ...addition.after, date: '2026-11-09', startTime: '14:00', endTime: '15:00' }
    for (const instant of ['2026-11-10T07:00:00.000Z', '2026-11-16T07:00:00.000Z', '2026-11-09T17:00:00.000Z']) {
      expect(rescheduleExpired(preview, instant)).toBe(true)
      context.acceptanceClock.instant = instant
      await expect(applyReschedule(context.store, preview, context.options)).rejects.toThrow()
    }
  })
  it('validates edited final states instead of trusting an arbitrary client payload', async () => {
    const context = await setup()
    await context.changeSettings(settings => { settings.moduleDemands[0].weeklyTargetMinutes = 180 })
    const preview = await context.capture(), bad = structuredClone(preview)
    const addition = bad.changes.find(change => change.kind === 'add')!
    if (addition.kind === 'remove') throw new Error('fixture')
    addition.after.date = '2026-11-08'
    const before = new Map(context.data); context.storage.setItem.mockClear()
    await expect(applyReschedule(context.store, bad, context.options)).rejects.toThrow()
    expect(context.data).toEqual(before); expect(context.storage.setItem).not.toHaveBeenCalled()
    const good = editAdaptiveChange(preview, addition.after.proposalId, { ...addition.after, date: '2026-11-13', startTime: '14:00', endTime: '15:00', goal: 'Selbst angepasst' })
    await applyReschedule(context.store, { ...preview, ...good, edited: true }, context.options)
    const state = await context.root.load()
    expect(state.blocks.some(block => block.goal === 'Selbst angepasst' && state.lockedBlockIds?.includes(block.id))).toBe(true)
  })
  it('protects manual edits to planner blocks and persists explicit protection across reloads', async () => {
    const context = await setup(), original = context.seed.blocks[0]
    await context.sources.blocks.update(original.id, { ...original, goal: 'Persönlich angepasst' })
    expect((await context.root.load()).lockedBlockIds).toContain(original.id)
    await context.store.setBlockProtection(original.id, false, (await context.root.load()).revision)
    expect((await new LocalStorageLearningActivityRepository({ storage: context.storage }).load()).lockedBlockIds).not.toContain(original.id)
  })
  it.each([1, 2, 3] as const)('migrates old V%s storage on the first adaptive write, preserving original blocks', async version => {
    const context = await previewFixture(), original = block()
    const { source: _source, ...legacy } = original
    const raw = JSON.stringify(version === 3 ? { ...emptyActivityDocument(), version: 3, revision: 1, updatedAt: '2026-11-09T07:00:00.000Z', blocks: [original] }
      : { version, blocks: [version === 1 ? legacy : original], ...(version === 2 ? { acceptedPlans: [] } : {}) })
    context.data.set(key, raw)
    const repository = new LocalStorageLearningBlockRepository({ storage: context.storage })
    const blocks = new LearningBlockStore(new LearningBlockService(repository, () => true))
    await blocks.reload()
    expect(context.data.get(key)).toBe(raw)
    const planning = await context.planningRepository.load(), activity = await repository.activityRepository.load(), modules = await context.moduleRepository.list()
    const plan = planAdaptiveWeek({ weekOf: context.week, planningInstant: context.instant, settings: planning.settings, modules, existingBlocks: activity.blocks, sessions: [] })
    const preview = { ...plan, operationId: id(800), sourceVersion: planningSourceVersion(modules, activity.blocks, planning, activity.revision), activityRevision: activity.revision, activityVersion: canonical(activity),
      planningRevision: planning.revision, createdAt: context.instant, edited: false }
    context.storage.setItem.mockClear()
    await applyReschedule(repository.activityStore, preview, { reader: context.acceptanceReader, now: () => context.instant })
    expect(context.storage.setItem).toHaveBeenCalledTimes(1)
    expect(blocks.getSnapshot().blocks.find(block => block.id === original.id)).toEqual(original)
    expect((await repository.activityRepository.load()).version).toBe(3)
  })
  it.each(['locks', 'duplicate-operation', 'missing-id', 'future-receipt'] as const)('rejects corrupt V3 adaptive metadata without overwriting it: %s', async corruption => {
    const context = await setup()
    await context.changeSettings(settings => { settings.moduleDemands[0].weeklyTargetMinutes = 180 })
    const preview = await context.capture()
    await applyReschedule(context.store, preview, context.options)
    const state = JSON.parse(context.data.get(key)!)
    if (corruption === 'locks') state.lockedBlockIds = [id(999)]
    if (corruption === 'duplicate-operation') state.rescheduleReceipts.push(state.rescheduleReceipts[0])
    if (corruption === 'missing-id') state.rescheduleReceipts[0].addedBlockIds = [id(999)]
    if (corruption === 'future-receipt') state.rescheduleReceipts[0].appliedAt = '2099-01-01T00:00:00.000Z'
    const raw = JSON.stringify(state); context.data.set(key, raw); context.storage.setItem.mockClear()
    await expect(applyReschedule(context.store, preview, context.options)).rejects.toThrow()
    expect(context.data.get(key)).toBe(raw); expect(context.storage.setItem).not.toHaveBeenCalled()
  })
  it('rejects a forged removal of a manual or reported block in a complete final-state check', async () => {
    const context = await setup()
    const manual = await context.sources.blocks.create({ moduleId: id(1), date: '2026-11-13', startTime: '15:00', endTime: '16:00', goal: 'Geschützt' })
    const preview = await context.capture()
    preview.changes = [{ kind: 'remove', before: manual, reason: 'Manipuliert' }]
    const before = context.data.get(key); context.storage.setItem.mockClear()
    await expect(applyReschedule(context.store, preview, context.options)).rejects.toThrow(/geschützter/)
    expect(context.data.get(key)).toBe(before); expect(context.storage.setItem).not.toHaveBeenCalled()
  })
})
