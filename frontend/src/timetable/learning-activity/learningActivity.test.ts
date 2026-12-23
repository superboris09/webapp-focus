import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { LocalStorageLearningActivityRepository, LEARNING_ACTIVITY_STORAGE_KEY as key } from './LocalStorageLearningActivityRepository'
import { LocalStorageLearningBlockRepository } from '../learning-blocks/repository'
import { LearningBlockStore } from '../learning-blocks/store'
import { LearningBlockService } from '../learning-blocks/service'
import { StudySessionService } from '../sessions/service'
import { ActivityRevisionConflictError, LearningBlockStorageError } from './errors'
import { SessionRevisionConflictError } from '../sessions/commands'
import { allocation, block, id, now, session } from '../sessions/fixtures'
import type { SessionCommand, StudySession } from '../sessions/types'
import type { LearningActivityDocument } from './types'
import { previewFixture } from '../planning/previewFixtures'
import { createPreview, readPlanningSources, previewIsStale } from '../planning/preview'
import { LocalAcceptanceDataReader } from '../planning/acceptance'
import { resetLanguageForTests } from '../../i18n/language'

beforeEach(() => resetLanguageForTests('de'))
afterEach(() => resetLanguageForTests('en'))

function command(value = session()): SessionCommand { return { commandId: value.commandId, expectedRevision: value.revision - 1, session: value } }
function spontaneous(): StudySession { return { ...session(), kind: 'spontaneous', planned: null, outcome: null } }
function correction(value: StudySession, minutes = 20): StudySession {
  return { ...value, revision: value.revision + 1, commandId: id(500 + value.revision), allocations: value.allocations.map(part => ({ ...part, minutes })) }
}
function setup(version: 1 | 2 | null = 2) {
  const original = block(1)
  const { source: _source, ...legacy } = original
  const data = new Map<string, string>([['focus.demo.modules', 'unchanged'], ['focus.demo.planning', 'unchanged']])
  if (version) data.set(key, JSON.stringify({ version, blocks: [version === 1 ? legacy : original], ...(version === 2 ? { acceptedPlans: [] } : {}) }))
  const storage = { getItem: vi.fn((name: string) => data.get(name) ?? null), setItem: vi.fn((name: string, value: string) => { data.set(name, value) }) }
  const root = new LocalStorageLearningActivityRepository({ storage, now: () => now })
  const repository = new LocalStorageLearningBlockRepository({ activityRepository: root, now: () => now, createId: () => id(800) })
  const blocks = new LearningBlockStore(new LearningBlockService(repository, () => true))
  const sessions = new StudySessionService(root.getStore(), { now: () => now, moduleIds: async () => [id(1), id(2)] })
  return { data, storage, root, repository, blocks, sessions, original }
}

describe('V3 migration and persistence', () => {
  it.each([1, 2] as const)('reads V%s without writes and migrates all fields only with one successful write', async version => {
    const { data, storage, root, sessions, original } = setup(version)
    const before = new Map(data)
    const loaded = await root.load()
    expect(loaded).toMatchObject({ revision: 0, updatedAt: null, blocks: [original], sessions: [], sessionHistory: [], sessionReceipts: [] })
    expect(data).toEqual(before)
    expect(storage.setItem).not.toHaveBeenCalled()
    await sessions.record(command(), 0)
    expect(storage.setItem).toHaveBeenCalledTimes(1)
    expect([...data].filter(([name]) => name !== key)).toEqual([...before].filter(([name]) => name !== key))
    const fresh = new LocalStorageLearningActivityRepository({ storage })
    const restored = await fresh.load()
    expect(restored).toEqual(root.getLoadedDocument())
    expect(restored).toMatchObject({ version: 3, revision: 1, blocks: [original], sessions: [session()], sessionHistory: [{ documentRevision: 1, session: session() }] })
    expect(restored.sessionReceipts).toHaveLength(1)
    expect(storage.setItem).toHaveBeenCalledTimes(1)
  })
  it.each([1, 2] as const)('keeps V%s bytes and visible state after failed migration and supports retry', async version => {
    const { data, storage, root, blocks, sessions } = setup(version)
    await blocks.reload()
    const before = new Map(data), visible = blocks.getSnapshot().blocks
    storage.setItem.mockImplementationOnce(() => { throw new Error('QuotaExceededError') })
    await expect(sessions.record(command(), 0)).rejects.toBeInstanceOf(LearningBlockStorageError)
    expect(data).toEqual(before)
    expect(blocks.getSnapshot()).toMatchObject({ blocks: visible, activityRevision: 0, isSaving: false, error: expect.any(Error) })
    expect(root.getStore().getSnapshot().document!.sessions).toEqual([])
    await sessions.record(command(), 0)
    expect(blocks.getSnapshot()).toMatchObject({ activityRevision: 1, error: null })
  })
  it('supports empty storage without inventing session results', async () => {
    const { root, storage, blocks, data } = setup(null)
    expect((await root.load()).sessions).toEqual([])
    expect(storage.setItem).not.toHaveBeenCalled()
    await blocks.create({ ...block(), date: '2026-11-12' })
    expect(JSON.parse(data.get(key)!)).toMatchObject({ revision: 1, sessions: [], sessionReceipts: [], sessionHistory: [] })
  })
  it.each(['{', '{"version":99}', '{"version":3,"blocks":[]}', '{"version":2,"blocks":[],"acceptedPlans":null}'])('does not overwrite unknown or damaged data: %s', async raw => {
    const { data, storage, root, repository, sessions } = setup()
    data.set(key, raw)
    await expect(root.load()).rejects.toBeInstanceOf(LearningBlockStorageError)
    await expect(sessions.record(command(), 0)).rejects.toBeInstanceOf(LearningBlockStorageError)
    await expect(repository.remove(block(1).id)).rejects.toBeInstanceOf(LearningBlockStorageError)
    expect(data.get(key)).toBe(raw)
    expect(storage.setItem).not.toHaveBeenCalled()
  })
  it('reports read errors without a write and recovers on reload', async () => {
    const { blocks, storage } = setup()
    storage.getItem.mockImplementationOnce(() => { throw new Error('SecurityError') })
    await expect(blocks.reload()).rejects.toBeInstanceOf(LearningBlockStorageError)
    expect(blocks.getSnapshot()).toMatchObject({ hasLoaded: false, error: expect.any(Error), isLoading: false })
    expect(storage.setItem).not.toHaveBeenCalled()
    await blocks.reload()
    expect(blocks.getSnapshot()).toMatchObject({ hasLoaded: true, error: null })
  })
})

describe('Effective sessions, corrections and history', () => {
  it.each(['completed', 'partial', 'skipped', 'changed'] as const)('persists and restores %s with module-specific allocations', async outcome => {
    const { sessions, root } = setup()
    const value = session(outcome)
    await sessions.record(command(value), 0)
    expect(await sessions.get(value.id)).toEqual(value)
    expect((await root.load()).sessions).toEqual([value])
    expect(await sessions.get(id(999))).toBeNull()
    expect(await sessions.history()).toEqual([{ documentRevision: 1, session: value }])
  })
  it('replaces effective learning on correction, retains old revisions and replays old commands without rollback', async () => {
    const { sessions, root, storage } = setup()
    const first = session(), second = correction(first), third = correction(second, 25)
    await sessions.record(command(first), 0)
    await sessions.record(command(second), 1)
    await sessions.record(command(third), 2)
    const before = storage.setItem.mock.calls.length
    expect((await sessions.record(command(first), 0)).alreadyApplied).toBe(true)
    expect((await sessions.record(command(second), 1)).session).toEqual(third)
    const state = await root.load()
    expect(state.sessions).toEqual([third])
    expect(state.sessions.flatMap(value => value.allocations).reduce((sum, part) => sum + part.minutes, 0)).toBe(25)
    expect(state.sessionReceipts).toHaveLength(3)
    expect((await sessions.history(first.id)).map(entry => entry.session)).toEqual([first, second, third])
    expect(await sessions.history(id(999))).toEqual([])
    expect(storage.setItem).toHaveBeenCalledTimes(before)
  })
  it('captures spontaneous learning, multiple modules and unknown feedback without a planned block', async () => {
    const { sessions, root } = setup(null)
    const value = { ...spontaneous(), allocations: [allocation(), allocation(2, { moduleId: id(2), minutes: 15, feedback: { understanding: 3, moduleProgressPercent: 0, note: '' } })] }
    await sessions.record(command(value), 0)
    expect((await root.load()).sessions).toEqual([value])
    expect((await root.load()).blocks).toEqual([])
  })
  it('rejects reused action IDs with changed contents and a second effective result for the same block', async () => {
    const { sessions, storage, root } = setup()
    await sessions.record(command(), 0)
    await expect(sessions.record(command({ ...session(), feedback: { understanding: 4, moduleProgressPercent: null, note: '' } }), 1)).rejects.toBeInstanceOf(SessionRevisionConflictError)
    await expect(sessions.record(command({ ...session(), id: id(777), commandId: id(778) }), 1)).rejects.toThrow(/Doppelte/)
    expect(storage.setItem).toHaveBeenCalledTimes(1)
    expect((await root.load()).sessions).toEqual([session()])
  })
  it('rejects stale document and session revisions without partial changes', async () => {
    const { sessions, data, storage } = setup()
    await sessions.record(command(), 0)
    const before = data.get(key)
    await expect(sessions.record(command(correction(session())), 0)).rejects.toBeInstanceOf(ActivityRevisionConflictError)
    const invalid = correction(session()); invalid.revision = 3
    await expect(sessions.record(command(invalid), 1)).rejects.toBeInstanceOf(SessionRevisionConflictError)
    expect(data.get(key)).toBe(before)
    expect(storage.setItem).toHaveBeenCalledTimes(1)
  })
  it.each(['missing-block', 'wrong-snapshot', 'future', 'unknown-module', 'overlapping-allocations'] as const)('rejects invalid session data: %s', async problem => {
    const { sessions, storage } = setup()
    const value = session()
    if (value.kind !== 'planned') throw new Error('fixture')
    if (problem === 'missing-block') value.planned.blockId = id(999)
    if (problem === 'wrong-snapshot') value.planned.goal = 'invented'
    if (problem === 'future') value.updatedAt = '2028-01-01T00:00:00.000Z'
    if (problem === 'unknown-module') value.allocations[0].moduleId = id(999)
    if (problem === 'overlapping-allocations') value.allocations = [allocation(1, { minutes: 40, startedAt: '2026-11-09T08:00:00.000Z', endedAt: '2026-11-09T08:40:00.000Z' }), allocation(2, { minutes: 40, startedAt: '2026-11-09T08:20:00.000Z', endedAt: '2026-11-09T09:00:00.000Z' })]
    await expect(sessions.record(command(value), 0)).rejects.toThrow()
    expect(storage.setItem).not.toHaveBeenCalled()
  })
  it('retains historical orphan module references but rejects new references to deleted modules', async () => {
    const { root, sessions } = setup()
    await sessions.record(command(), 0)
    const orphanService = new StudySessionService(root.getStore(), { now: () => now, moduleIds: async () => [] })
    await orphanService.record(command(correction(session())), 1)
    const changed = correction(correction(session()))
    changed.allocations[0].moduleId = id(2)
    if (changed.kind === 'planned') changed.outcome = 'changed'
    await expect(orphanService.record(command(changed), 2)).rejects.toThrow(/Modulreferenz/)
    expect((await root.load()).revision).toBe(2)
  })
})

describe('History protection and shared write boundary', () => {
  it.each(['delete', 'archive'] as const)('retains snapshots after block edit and %s, and permits later corrections', async action => {
    const { sessions, repository, root, blocks, original } = setup()
    await sessions.record(command(), 0)
    await blocks.update(original.id, { ...original, date: '2026-11-12', goal: 'new goal' })
    const effective = (await root.load()).sessions[0]
    expect(effective).toEqual(session())
    if (action === 'delete') await blocks.remove(original.id)
    else await root.getStore().archiveBlock(original.id, 2)
    const state = await root.load()
    expect(state.blocks).toEqual([])
    expect(state.archivedBlocks).toEqual([{ block: { ...original, date: '2026-11-12', goal: 'new goal', updatedAt: now }, archivedAt: now, reason: action === 'delete' ? 'deleted' : 'archived' }])
    await sessions.record(command(correction(session())), 3)
    expect(await repository.list()).toEqual([])
    expect((await root.load()).sessions).toEqual([correction(session())])
    expect(blocks.getSnapshot().blocks).toEqual([])
  })
  it('does not reuse IDs of archived blocks', async () => {
    const { repository, root, original } = setup()
    await repository.remove(original.id)
    const collision = new LocalStorageLearningBlockRepository({ activityRepository: root, createId: () => original.id })
    await expect(collision.create({ ...original, date: '2026-11-12' })).rejects.toThrow(/doppelte/)
  })
  it('serializes session and block operations on one queue with common flags and snapshots', async () => {
    const { root, blocks, repository } = setup()
    await blocks.reload()
    let release!: (ids: string[]) => void
    const gate = new Promise<string[]>(resolve => { release = resolve })
    const sessions = new StudySessionService(root.getStore(), { now: () => now, moduleIds: () => gate })
    const recording = sessions.record(command(), 0)
    const editing = blocks.update(block(1).id, { ...block(1), goal: 'queued' })
    expect(blocks.getSnapshot().isSaving).toBe(true)
    expect(root.getStore().getSnapshot().isSaving).toBe(true)
    await Promise.resolve()
    expect((await repository.list())[0].goal).not.toBe('queued')
    release([id(1), id(2)])
    await Promise.all([recording, editing])
    expect(blocks.getSnapshot()).toMatchObject({ activityRevision: 2, isSaving: false, error: null })
    expect(root.getStore().getSnapshot().document).toMatchObject({ sessions: [session()], blocks: [expect.objectContaining({ goal: 'queued' })] })
    expect(new LearningBlockStore(new LearningBlockService(repository, () => true)).activityStore).toBe(blocks.activityStore)
  })
  it('rejects stale queued feedback after an earlier block write and recovers the queue after failure', async () => {
    const { sessions, blocks, root } = setup()
    const editing = blocks.update(block(1).id, { ...block(1), goal: 'edited' })
    const recording = sessions.record(command(), 0)
    await editing
    await expect(recording).rejects.toBeInstanceOf(ActivityRevisionConflictError)
    const value = session()
    if (value.kind !== 'planned') throw new Error('fixture')
    value.planned.goal = 'edited'
    await sessions.record(command(value), 1)
    expect((await root.load()).sessions).toEqual([value])
  })
  it('detects external revisions, reloads both facades, and preserves external session data on block writes', async () => {
    const { sessions, blocks, root, storage } = setup()
    await blocks.reload()
    const other = new LocalStorageLearningActivityRepository({ storage, now: () => now })
    await other.recordSession(command(), 0, { planningInstant: now, moduleIds: [id(1)] })
    await expect(sessions.record(command(correction(session())), 0)).rejects.toBeInstanceOf(ActivityRevisionConflictError)
    await blocks.reload()
    expect(root.getStore().getSnapshot().document!.sessions).toEqual([session()])
    expect(blocks.getSnapshot().activityRevision).toBe(1)
    await blocks.update(block(1).id, { ...block(1), goal: 'after external session' })
    expect((await other.load()).sessions).toEqual([session()])
  })
  it('detects an external change during the final commit precondition', async () => {
    const { root, data, storage } = setup()
    const before = data.get(key)!
    expect(() => root.commit(0, current => current, () => data.set(key, before + ' '))).toThrow(ActivityRevisionConflictError)
    expect(data.get(key)).toBe(before + ' ')
    expect(storage.setItem).not.toHaveBeenCalled()
  })
})

describe('Full V3 validation', () => {
  it.each(['missing-history', 'wrong-receipt', 'duplicate-history', 'wrong-session', 'missing-block', 'duplicate-block', 'bad-goal', 'revision-zero', 'missing-array'] as const)('blocks corrupt V3 rather than repairing or overwriting it: %s', async corruption => {
    const { sessions, root, data, storage, blocks } = setup()
    await sessions.record(command(), 0)
    const state = JSON.parse(data.get(key)!) as LearningActivityDocument
    if (corruption === 'missing-history') state.sessionHistory = []
    if (corruption === 'wrong-receipt') state.sessionReceipts[0].fingerprint = 'tampered'
    if (corruption === 'duplicate-history') state.sessionHistory.push(state.sessionHistory[0])
    if (corruption === 'wrong-session') state.sessions[0].allocations[0].minutes = 5
    if (corruption === 'missing-block') state.blocks = []
    if (corruption === 'duplicate-block') state.blocks.push(state.blocks[0])
    if (corruption === 'bad-goal') state.weeklyGoalSnapshots = [{ id: id(900), weekStart: '2026-11-10', timeZone: 'Europe/Berlin', revision: 1, sourcePlanningRevision: 1, createdAt: now, targets: [] }]
    if (corruption === 'revision-zero') state.revision = 0
    if (corruption === 'missing-array') delete (state as Partial<LearningActivityDocument>).archivedBlocks
    const raw = JSON.stringify(state)
    data.set(key, raw); storage.setItem.mockClear()
    await expect(root.load()).rejects.toBeInstanceOf(LearningBlockStorageError)
    await expect(blocks.remove(block(1).id)).rejects.toBeInstanceOf(LearningBlockStorageError)
    expect(data.get(key)).toBe(raw)
    expect(storage.setItem).not.toHaveBeenCalled()
  })
  it('preserves prepared weekly goal snapshots, including unknown versus zero targets', async () => {
    const { root, repository } = setup()
    const goal = { id: id(900), weekStart: '2026-11-09', timeZone: 'Europe/Berlin', revision: 1, sourcePlanningRevision: 1, createdAt: now, targets: [{ moduleId: id(1), minutes: null }, { moduleId: id(2), minutes: 0 }] }
    root.commit(0, current => ({ ...current, weeklyGoalSnapshots: [goal] }))
    await repository.remove(block(1).id)
    expect((await root.load()).weeklyGoalSnapshots).toEqual([goal])
  })
})

describe('Existing plan acceptance with V3 sessions', () => {
  it('retains V2 planner provenance and receipts, supports editing/deleting after migration, and never resurrects accepted blocks', async () => {
    const context = await previewFixture()
    const preview = createPreview(context.sources, context.week, context.instant, 'v2/plan')
    const accepted = await context.sources.blocks.acceptPlan({ preview, externalEpoch: 0 })
    // Genuine legacy envelope, without any of the V3-only fields.
    const legacyRaw = JSON.stringify({ version: 2, blocks: accepted.blocks, acceptedPlans: [accepted.receipt] })
    context.data.set(key, legacyRaw); context.storage.setItem.mockClear()
    await context.sources.blocks.reload()
    expect(context.data.get(key)).toBe(legacyRaw)
    expect(context.storage.setItem).not.toHaveBeenCalled()
    const original = accepted.blocks[0], value = session()
    if (value.kind !== 'planned') throw new Error('fixture')
    value.planned = { blockId: original.id, moduleId: original.moduleId, date: original.date, startTime: original.startTime, endTime: original.endTime, goal: original.goal, timeZone: 'Europe/Berlin' }
    const service = new StudySessionService(context.sources.blocks.activityStore!, { now: () => now, moduleIds: async () => [id(1)] })
    await service.record(command(value), 0)
    await context.sources.blocks.update(original.id, { ...original, goal: 'changed after migration' })
    await context.sources.blocks.remove(original.id)
    const retried = await context.sources.blocks.acceptPlan({ preview, externalEpoch: 0 })
    expect(retried.alreadyAccepted).toBe(true)
    expect(retried.receipt).toEqual(accepted.receipt)
    expect(retried.blocks.some(block => block.id === original.id)).toBe(false)
    const restored = await new LocalStorageLearningActivityRepository({ storage: context.storage }).load()
    expect(restored.acceptedPlans).toEqual([accepted.receipt])
    expect(restored.archivedBlocks[0].block).toMatchObject({ source: 'planner', planId: preview.planId, proposalBlockId: original.source === 'planner' ? original.proposalBlockId : '' })
    expect(restored.sessions).toEqual([value])
    expect(createPreview(context.sources, context.week, now, 'next').input.existingBlocks).toEqual(retried.blocks)
  })
  it('invalidates a preview on session-only writes and accepts a fresh plan without losing learning', async () => {
    const context = await previewFixture()
    const before = createPreview(context.sources, context.week, context.instant, 'before/session')
    const root = context.blockRepository.activityRepository
    const service = new StudySessionService(root.getStore(), { now: () => now, moduleIds: async () => [id(1)] })
    await service.record(command(spontaneous()), 0)
    expect(previewIsStale(before, readPlanningSources(context.sources).sourceVersion, 0)).toBe(true)
    await expect(context.sources.blocks.acceptPlan({ preview: before, externalEpoch: 0 })).rejects.toThrow(/Ausgangsdaten/)
    await context.sources.blocks.reload()
    const fresh = createPreview(context.sources, context.week, now, 'after/session')
    context.acceptanceClock.instant = now
    await context.sources.blocks.acceptPlan({ preview: fresh, externalEpoch: 0 })
    expect((await root.load()).sessions).toEqual([spontaneous()])
    expect((await new LocalAcceptanceDataReader(context.storage).read()).activityRevision).toBe(2)
  })
})
