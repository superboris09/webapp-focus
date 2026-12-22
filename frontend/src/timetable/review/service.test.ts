import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { persistenceFixture, reportNow, reportInput } from './testFixtures'
import { captureWeeklyGoals, confirmCarryover, createCarryoverPreview } from './service'
import { LocalAcceptanceDataReader } from '../planning/acceptance'
import { carryoverAdditions } from './goals'
import { createPreview } from '../planning/preview'
import { planAdaptiveWeek } from '../planning/adaptive/engine'
import { weeklyReport } from './report'
import { id } from '../planning/engine/fixtures'
import { LocalStorageLearningActivityRepository, LEARNING_ACTIVITY_STORAGE_KEY as key } from '../learning-activity/LocalStorageLearningActivityRepository'
import { ActivityRevisionConflictError } from '../learning-activity/errors'
import { previewFixture } from '../planning/previewFixtures'
import { block } from '../planning/engine/fixtures'
import { resetLanguageForTests } from '../../i18n/language'

beforeEach(() => resetLanguageForTests('de'))
afterEach(() => resetLanguageForTests('en'))

async function setup() {
  const context = await persistenceFixture()
  const options = { reader: context.acceptanceReader, now: () => reportNow }
  const preview = createCarryoverPreview(await context.acceptanceReader.read(), '2026-11-02', reportNow, id(950))
  return { ...context, options, preview }
}
describe('Weekly reference and carryover persistence', () => {
  it('keeps reading and opening a recommendation completely write-free', async () => {
    const context = await setup(), before = new Map(context.data)
    weeklyReport(reportInput()); createCarryoverPreview(await context.acceptanceReader.read(), '2026-11-02', reportNow, id(951))
    expect(context.data).toEqual(before); expect(context.storage.setItem).not.toHaveBeenCalled()
  })
  it('records consent, source basis and next-week reference atomically without modifying any block, session or setting', async () => {
    const context = await setup(), before = await context.root.load(), others = new Map([...context.data].filter(([name]) => name !== key))
    const result = await confirmCarryover(context.store, context.preview, context.options)
    expect(result.alreadyApplied).toBe(false)
    expect(context.storage.setItem).toHaveBeenCalledTimes(1)
    const restored = await new LocalStorageLearningActivityRepository({ storage: context.storage }).load()
    expect(restored.revision).toBe(before.revision + 1)
    for (const field of ['blocks', 'archivedBlocks', 'sessions', 'sessionHistory', 'sessionReceipts', 'acceptedPlans'] as const) expect(restored[field]).toEqual(before[field])
    expect(restored.weeklyGoalSnapshots[0]).toEqual(before.weeklyGoalSnapshots[0])
    expect(restored.weeklyGoalSnapshots[1]).toMatchObject({ weekStart: '2026-11-09', source: { kind: 'carryover-confirmation' }, targets: [{ moduleId: id(1), minutes: 120 }] })
    expect(restored.carryoverReceipts).toEqual([result.receipt])
    expect(result.receipt).toMatchObject({ sourceWeekStart: '2026-11-02', targetWeekStart: '2026-11-09', sourceSnapshotId: id(900), sourceActivityRevision: 1,
      targets: [{ moduleId: id(1), minutes: 60, sourceTargetMinutes: 360, sourceActualMinutes: 240, baseTargetMinutes: 120 }] })
    for (const [name, value] of others) expect(context.data.get(name)).toBe(value)
  })
  it('includes the accepted addition exactly once in normal and adaptive planning and retains the historical base target', async () => {
    const context = await setup()
    await confirmCarryover(context.store, context.preview, context.options)
    const normal = createPreview(context.sources, '2026-11-09', reportNow, 'plan/with-carryover')
    expect(normal.plan.modules[0]).toMatchObject({ weeklyGoalMinutes: 180, requestedMinutes: 180, proposedMinutes: 180 })
    await context.sources.blocks.acceptPlan({ preview: normal, externalEpoch: 0 })
    const second = createPreview(context.sources, '2026-11-09', reportNow, 'plan/again')
    expect(second.plan.proposedMinutes).toBe(0)
    const current = await context.root.load(), planning = await context.planningRepository.load(), modules = await context.moduleRepository.list()
    const adaptive = planAdaptiveWeek({ weekOf: '2026-11-09', planningInstant: reportNow, settings: planning.settings, modules, existingBlocks: current.blocks,
      sessions: current.sessions, weeklyGoalAdditions: carryoverAdditions(current.carryoverReceipts, '2026-11-09') })
    expect(adaptive.changes).toEqual([])
    expect(adaptive.needsAttention).toBe(false)
    expect(current.weeklyGoalSnapshots.find(value => value.weekStart === '2026-11-09')!.targets[0].minutes).toBe(120)
  })
  it('keeps original goals unchanged when today’s settings change and planning is confirmed again', async () => {
    const context = await setup(), initial = structuredClone(context.document.weeklyGoalSnapshots)
    await captureWeeklyGoals(context.store, '2026-11-09', context.options)
    const originalNext = (await context.root.load()).weeklyGoalSnapshots.find(value => value.weekStart === '2026-11-09')!
    const current = await context.planningRepository.load(), settings = structuredClone(current.settings)
    settings.moduleDemands[0].weeklyTargetMinutes = 240
    await context.sources.planning.save(settings, current.revision)
    await captureWeeklyGoals(context.store, '2026-11-09', context.options)
    const state = await context.root.load()
    expect(state.weeklyGoalSnapshots[0]).toEqual(initial[0]); expect(state.weeklyGoalSnapshots[1]).toEqual(originalNext)
    expect(weeklyReport({ ...reportInput(), document: state }).modules[0].originalTargetMinutes).toBe(360)
  })
  it('uses the original snapshot timezone and never overwrites an existing future goal on consent', async () => {
    const context = await setup()
    await captureWeeklyGoals(context.store, '2026-11-09', context.options)
    const captured = (await context.root.load()).weeklyGoalSnapshots[1]
    const preview = createCarryoverPreview(await context.acceptanceReader.read(), '2026-11-02', reportNow, id(952))
    await confirmCarryover(context.store, preview, context.options)
    expect((await context.root.load()).weeklyGoalSnapshots[1]).toEqual(captured)
  })
  it('makes exact and concurrently queued retries idempotent', async () => {
    const context = await setup()
    const results = await Promise.all([confirmCarryover(context.store, context.preview, context.options), confirmCarryover(context.store, context.preview, context.options)])
    expect(results.map(result => result.alreadyApplied)).toEqual([false, true])
    expect(context.storage.setItem).toHaveBeenCalledTimes(1)
    const current = context.data.get(key)
    const later = { ...context.options, now: () => '2027-01-01T00:00:00.000Z' }
    expect((await confirmCarryover(context.store, context.preview, later)).alreadyApplied).toBe(true)
    expect(context.data.get(key)).toBe(current)
  })
  it('recognizes the same operation accepted by another queue during concurrent source reads', async () => {
    const context = await setup(), other = new LocalStorageLearningActivityRepository({ storage: context.storage })
    let count = 0, release!: () => void
    const gate = new Promise<void>(resolve => { release = resolve })
    const reader = { read: async () => { const value = await context.acceptanceReader.read(); if (++count === 2) release(); await gate; return value } }
    const results = await Promise.all([confirmCarryover(context.store, context.preview, { ...context.options, reader }), confirmCarryover(other.getStore(), context.preview, { ...context.options, reader })])
    expect(results.filter(result => !result.alreadyApplied)).toHaveLength(1)
    expect(results[0].receipt).toEqual(results[1].receipt)
    expect(context.storage.setItem).toHaveBeenCalledTimes(1)
  })
  it('rejects changed payloads under an existing operation ID and a second operation for the same source deficit', async () => {
    const context = await setup()
    const first = await confirmCarryover(context.store, context.preview, context.options)
    const changed = structuredClone(context.preview); changed.targets[0].minutes++
    await expect(confirmCarryover(context.store, changed, context.options)).rejects.toBeInstanceOf(ActivityRevisionConflictError)
    const current = await context.root.load()
    await expect(context.root.confirmCarryover({ expectedRevision: current.revision, receipt: { ...first.receipt, operationId: id(953), requestFingerprint: 'b'.repeat(64), sourceActivityRevision: current.revision } }, () => undefined)).rejects.toBeInstanceOf(ActivityRevisionConflictError)
    const repeated = createCarryoverPreview(await context.acceptanceReader.read(), '2026-11-02', reportNow, id(954))
    expect(repeated.targets).toEqual([])
    expect(context.storage.setItem).toHaveBeenCalledTimes(1)
  })
  it('does not roll an incoming deficit forward as another new deficit', async () => {
    const context = await setup(); await confirmCarryover(context.store, context.preview, context.options)
    const current = await context.root.load()
    const secondWeek = weeklyReport({ ...reportInput(), document: current, weekOf: '2026-11-09', planningInstant: '2026-11-16T07:00:00.000Z' })
    expect(secondWeek.modules[0]).toMatchObject({ originalTargetMinutes: 120, incomingMinutes: 60, openMinutes: 180, baseShortfallMinutes: 120 })
    const next = createCarryoverPreview({ ...(await context.acceptanceReader.read()), activity: current }, '2026-11-09', '2026-11-16T07:00:00.000Z', id(955))
    expect(next.targets[0].minutes).toBe(60) // Half of the new base deficit 120, not half of 180.
  })
  it('retains receipt basis after a later session correction and never creates a second transfer', async () => {
    const context = await setup(); await confirmCarryover(context.store, context.preview, context.options)
    const current = await context.root.load(), previous = current.sessions[0], corrected = structuredClone(previous)
    corrected.revision = 2; corrected.commandId = id(660); corrected.allocations[0].minutes = 360
    await context.root.recordSession({ commandId: corrected.commandId, expectedRevision: 1, session: corrected }, current.revision, { planningInstant: reportNow })
    const state = await context.root.load()
    expect(weeklyReport({ ...reportInput(), document: state }).modules[0]).toMatchObject({ transferredMinutes: 60, transferBasisChanged: true, achieved: true })
    expect(state.sessionHistory[0].session).toEqual(previous)
    expect(createCarryoverPreview(await context.acceptanceReader.read(), '2026-11-02', reportNow, id(956)).targets).toEqual([])
  })
  it.each(['session', 'goal', 'availability', 'module'] as const)('rejects stale recommendations after a %s change', async kind => {
    const context = await setup()
    if (kind === 'session') {
      const current = await context.root.load(), corrected = structuredClone(current.sessions[0]); corrected.revision = 2; corrected.commandId = id(661); corrected.allocations[0].minutes = 300
      await context.root.recordSession({ commandId: corrected.commandId, expectedRevision: 1, session: corrected }, current.revision, { planningInstant: reportNow })
    } else if (kind === 'module') await context.moduleRepository.update(id(1), { ...context.sources.modules.getSnapshot().modules[0], difficulty: 'hard' })
    else {
      const current = await context.planningRepository.load(), settings = structuredClone(current.settings)
      if (kind === 'goal') settings.moduleDemands[0].weeklyTargetMinutes = 180
      else settings.profile!.maxWeeklySelfStudyMinutes = 120
      await context.sources.planning.save(settings, current.revision)
    }
    const before = new Map(context.data); context.storage.setItem.mockClear()
    await expect(confirmCarryover(context.store, context.preview, context.options)).rejects.toBeInstanceOf(ActivityRevisionConflictError)
    expect(context.data).toEqual(before); expect(context.storage.setItem).not.toHaveBeenCalled()
  })
  it('retains all source bytes and visible state after quota failure and supports a retry', async () => {
    const context = await setup(), before = new Map(context.data), visible = context.store.getSnapshot().document
    context.storage.setItem.mockImplementationOnce(() => { throw new Error('QuotaExceededError') })
    await expect(confirmCarryover(context.store, context.preview, context.options)).rejects.toThrow(/gespeichert/)
    expect(context.data).toEqual(before); expect(context.store.getSnapshot().document).toEqual(visible)
    expect(context.preview.targets[0].minutes).toBe(60)
    expect((await confirmCarryover(context.store, context.preview, context.options)).alreadyApplied).toBe(false)
  })
  it('rechecks captured source bytes at the write boundary', async () => {
    const context = await setup(), old = context.data.get(key)
    const reader = { read: async () => {
      const data = await context.acceptanceReader.read()
      return { ...data, assertUnchanged: () => { context.data.set('focus.demo.modules', '{'); data.assertUnchanged() } }
    } }
    await expect(confirmCarryover(context.store, context.preview, { ...context.options, reader })).rejects.toThrow()
    expect(context.data.get(key)).toBe(old); expect(context.storage.setItem).not.toHaveBeenCalled()
  })
  it('rechecks week rollover and rejects a proposal whose target week has ended', async () => {
    const context = await setup()
    await expect(confirmCarryover(context.store, context.preview, { ...context.options, now: () => '2026-11-16T07:00:00.000Z' })).rejects.toBeInstanceOf(ActivityRevisionConflictError)
    expect(context.storage.setItem).not.toHaveBeenCalled()
  })
  it('never backfills missing historical reference goals', async () => {
    const context = await setup()
    await expect(captureWeeklyGoals(context.store, '2026-10-26', context.options)).rejects.toThrow(/vergangene Wochen/)
    expect(context.storage.setItem).not.toHaveBeenCalled()
  })
  it.each([1, 2, 3] as const)('captures a current reference with a single V%s migration write while keeping original blocks', async version => {
    const context = await previewFixture(), original = block(), { source: _source, ...legacy } = original
    const old = version === 3 ? { ...reportInput().document, blocks: [original], sessions: [], sessionReceipts: [], sessionHistory: [], weeklyGoalSnapshots: [] }
      : { version, blocks: [version === 1 ? legacy : original], ...(version === 2 ? { acceptedPlans: [] } : {}) }
    const raw = JSON.stringify(old); context.data.set(key, raw); await context.sources.blocks.reload(); context.storage.setItem.mockClear()
    expect(context.data.get(key)).toBe(raw)
    await captureWeeklyGoals(context.blockRepository.activityStore, '2026-11-09', { reader: context.acceptanceReader, now: () => reportNow })
    expect(context.storage.setItem).toHaveBeenCalledTimes(1)
    const restored = await context.blockRepository.activityRepository.load()
    expect(restored.blocks).toEqual([original]); expect(restored.sessions).toEqual([])
    expect(restored.weeklyGoalSnapshots).toHaveLength(1)
    await captureWeeklyGoals(context.blockRepository.activityStore, '2026-11-09', { reader: context.acceptanceReader, now: () => reportNow })
    expect(context.storage.setItem).toHaveBeenCalledTimes(1)
  })
  it.each(['unknown-version', 'invalid-reference', 'duplicate-source', 'wrong-minute-count', 'future-revision'] as const)('does not overwrite damaged stored data: %s', async kind => {
    const context = await setup(); await confirmCarryover(context.store, context.preview, context.options)
    const state = JSON.parse(context.data.get(key)!)
    if (kind === 'unknown-version') state.version = 99
    if (kind === 'invalid-reference') state.carryoverReceipts[0].sourceSnapshotId = id(999)
    if (kind === 'duplicate-source') state.carryoverReceipts.push({ ...state.carryoverReceipts[0], operationId: id(957) })
    if (kind === 'wrong-minute-count') state.carryoverReceipts[0].targets[0].minutes = -1
    if (kind === 'future-revision') state.carryoverReceipts[0].sourceActivityRevision = 999
    const raw = JSON.stringify(state); context.data.set(key, raw); context.storage.setItem.mockClear()
    await expect(context.root.load()).rejects.toThrow()
    await expect(confirmCarryover(context.store, context.preview, context.options)).rejects.toThrow()
    expect(context.data.get(key)).toBe(raw); expect(context.storage.setItem).not.toHaveBeenCalled()
  })
})
