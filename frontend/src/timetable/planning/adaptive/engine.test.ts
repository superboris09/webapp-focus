import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { fixture, block, id, timestamp, module } from '../engine/fixtures'
import { session, allocation, now } from '../../sessions/fixtures'
import type { StudySession } from '../../sessions/types'
import type { AdaptiveInput } from './types'
import { editAdaptiveChange, planAdaptiveWeek, validateAdaptiveChanges } from './engine'
import { planWeek } from '../engine/planWeek'
import { validatePlan } from '../engine/validatePlan'
import { automatic } from './testFixtures'
import { resetLanguageForTests } from '../../../i18n/language'

beforeEach(() => resetLanguageForTests('de'))
afterEach(() => resetLanguageForTests('en'))

function input(sessions: StudySession[] = []): AdaptiveInput {
  return { ...fixture(), planningInstant: now, sessions, existingBlocks: [block(1), automatic()] }
}

describe('Actual learning in the existing planning engine', () => {
  it.each([
    ['completed', 60, 0], ['partial', 40, 20], ['skipped', 0, 60], ['changed', 40, 60],
  ] as const)('accounts for %s without counting the original planned duration twice', (outcome, actual, additional) => {
    const reported = session(outcome)
    if (reported.allocations[0]) reported.allocations[0].minutes = actual
    const plan = planWeek(input([reported]))
    expect(plan.modules[0]).toMatchObject({ actualMinutes: outcome === 'changed' ? 0 : actual, futureReservedMinutes: 60, additionalNeededMinutes: additional })
    expect(plan.modules[0].openWeeklyGoalMinutes).toBe(120 - (outcome === 'changed' ? 0 : actual))
  })
  it('does not infer time goal completion from the completed outcome alone', () => {
    const plan = planWeek(input([session('completed')]))
    expect(plan.modules[0]).toMatchObject({ actualMinutes: 40, additionalNeededMinutes: 20 })
  })
  it('leaves past unreported learning unknown and conservatively reserves its load', () => {
    const value = input()
    value.settings = structuredClone(value.settings)
    value.settings.profile!.maxWeeklySelfStudyMinutes = 120
    const plan = planWeek(value)
    expect(plan.modules[0]).toMatchObject({ actualMinutes: 0, futureReservedMinutes: 60, pastUnreportedMinutes: 60, additionalNeededMinutes: 60, proposedMinutes: 0, unplannedMinutes: 60 })
    expect(plan.warnings.some(warning => warning.code === 'feedback-open')).toBe(true)
  })
  it('credits spontaneous actual minutes rather than fictitious calendar blocks', () => {
    const spontaneous: StudySession = { ...session(), kind: 'spontaneous', planned: null, outcome: null, allocations: [allocation(1, { minutes: 90 })] }
    const plan = planWeek({ ...input([spontaneous]), existingBlocks: [] })
    expect(plan.modules[0]).toMatchObject({ actualMinutes: 90, existingMinutes: 0, additionalNeededMinutes: 30, proposedMinutes: 30 })
  })
  it('respects daily and weekly actual load and module slots', () => {
    const spontaneous: StudySession = { ...session(), kind: 'spontaneous', planned: null, outcome: null, allocations: [allocation(1, { date: '2026-11-11', minutes: 180, moduleId: id(2) })] }
    const value = input([spontaneous]); value.existingBlocks = []
    const settings = structuredClone(value.settings); value.settings = settings
    settings.profile!.maxWeeklySelfStudyMinutes = 240; settings.profile!.maxModulesPerDay = 1
    settings.profile!.days[2].maxSelfStudyMinutes = 180
    const plan = planWeek(value)
    expect(plan.proposedMinutes).toBe(60)
    expect(plan.blocks.every(block => block.date !== '2026-11-11')).toBe(true)
    expect(validatePlan(value, plan.blocks)).toEqual([])
  })
  it('keeps unknown overall need unknown, without using progress percentages to deduct minutes twice', () => {
    const value = input([session()]), settings = structuredClone(value.settings)
    settings.moduleDemands[0] = { ...settings.moduleDemands[0], weeklyTargetMinutes: null, remainingMinutes: null, progressPercent: 95 }
    value.settings = settings
    expect(planWeek(value).modules[0]).toMatchObject({ remainingTotalMinutes: null, demandSource: 'unknown', additionalNeededMinutes: 0 })
  })
  it('derives remaining effort only after the estimate, keeping settings unchanged', () => {
    const reported = session(); reported.allocations[0].minutes = 90
    const value = input([reported]), settings = structuredClone(value.settings)
    settings.moduleDemands[0] = { ...settings.moduleDemands[0], remainingMinutes: 200, estimateSource: 'user', estimateUpdatedAt: timestamp, progressPercent: 80 }
    value.settings = settings; const before = structuredClone(settings)
    expect(planWeek(value).modules[0].remainingTotalMinutes).toBe(110)
    expect(settings).toEqual(before)
    settings.moduleDemands[0].estimateUpdatedAt = now
    expect(planWeek(value).modules[0].remainingTotalMinutes).toBe(200)
  })
  it('does not count a correction history as extra learning', () => {
    const effective = session(); effective.revision = 2; effective.commandId = id(909); effective.allocations[0].minutes = 15
    expect(planWeek(input([effective])).modules[0]).toMatchObject({ actualMinutes: 15, additionalNeededMinutes: 45 })
  })
  it('handles running reservations with seconds without creating fractional clock times', () => {
    const value = input(); value.planningInstant = '2026-11-12T08:30:30.000Z'
    const result = planAdaptiveWeek(value)
    expect(result.plan.modules[0].futureReservedMinutes).toBe(29.5)
    expect(Number.isSafeInteger(result.plan.modules[0].additionalNeededMinutes)).toBe(true)
    expect(result.changes.every(change => change.kind === 'remove' || /^\d{2}:\d{2}$/.test(change.after.endTime))).toBe(true)
  })
  it('uses remaining effort after prior-week learning when deriving a new weekly budget', () => {
    const reported = session(); reported.allocations[0].minutes = 90
    const value = input([reported]), settings = structuredClone(value.settings)
    value.settings = settings; value.weekOf = '2026-11-16'; value.planningInstant = '2026-11-16T07:00:00.000Z'; value.existingBlocks = []
    settings.moduleDemands[0] = { ...settings.moduleDemands[0], weeklyTargetMinutes: null, remainingMinutes: 200, estimateSource: 'user', estimateUpdatedAt: timestamp }
    expect(planWeek(value).modules[0]).toMatchObject({ requestedMinutes: 37, remainingTotalMinutes: 110, actualMinutes: 0 })
  })
})

describe('Deterministic adaptive orchestration of the existing planner', () => {
  it('prefers free slots and keeps an unaffected automatic reservation unchanged', () => {
    const plan = planAdaptiveWeek(input([session('skipped')]))
    expect(plan.changes.every(change => change.kind === 'add')).toBe(true)
    expect(plan.unchangedIds).toContain(id(102))
    expect(plan.changes.some(change => change.kind !== 'remove' && change.after.goal === session('skipped').planned?.goal)).toBe(true)
    expect(plan).toEqual(planAdaptiveWeek(input([session('skipped')])))
  })
  it('preserves partial academic goals and may redistribute an automatic block to cover a sub-minimum remainder', () => {
    const plan = planAdaptiveWeek(input([session('partial')]))
    expect(plan.openGoals).toContainEqual({ moduleId: id(1), goal: block(1).goal, reason: 'Das Lernziel wurde nur teilweise geschafft.' })
    expect(plan.plan.unplannedMinutes).toBe(0)
    expect(plan.changes.some(change => change.kind === 'move')).toBe(true)
    expect(plan.needsAttention).toBe(true)
  })
  it('does not show an unnecessary hint for an aligned completed session', () => {
    const reported = session('completed'); reported.allocations[0].minutes = 60
    const plan = planAdaptiveWeek(input([reported]))
    expect(plan.changes).toEqual([])
    expect(plan.needsAttention).toBe(false)
  })
  it('does not duplicate the initial normal weekly planning entry point', () => {
    expect(planAdaptiveWeek({ ...input(), existingBlocks: [] }).needsAttention).toBe(false)
  })
  it.each(['completed', 'partial', 'skipped', 'changed'] as const)('never moves a future block that already has a %s result', outcome => {
    const reported = session(outcome)
    const value = input([reported]); value.planningInstant = now
    // The session refers to a future planned date but actual learning already happened.
    if (reported.kind === 'planned') reported.planned.date = '2026-11-12'
    value.existingBlocks = [automatic(1, { date: '2026-11-12', goal: reported.planned?.goal ?? '' })]
    const result = planAdaptiveWeek(value)
    expect(result.protectedIds).toContain(id(101))
    expect(result.changes.some(change => change.kind !== 'add' && change.before.id === id(101))).toBe(false)
  })
  it('shortens an automatic block when actual learning took longer or extra spontaneous learning occurred', () => {
    const reported = session('completed'); reported.allocations[0].minutes = 90
    const result = planAdaptiveWeek(input([reported]))
    expect(result.changes).toHaveLength(1)
    expect(result.changes[0]).toMatchObject({ kind: 'move', before: { id: id(102) }, after: { startTime: '09:00', endTime: '09:30' } })
    expect(result.plan.unplannedMinutes).toBe(0)
  })
  it('removes excess automatic reservations after a reduced weekly target without claiming the academic goal was achieved', () => {
    const value = input(), settings = structuredClone(value.settings)
    settings.moduleDemands[0].weeklyTargetMinutes = 0; value.settings = settings
    const result = planAdaptiveWeek(value)
    expect(result.changes).toContainEqual(expect.objectContaining({ kind: 'remove', before: expect.objectContaining({ id: id(102) }) }))
    expect(result.openGoals.some(goal => goal.goal === automatic().goal)).toBe(true)
  })
  it.each(['commitment', 'absence', 'day-override'] as const)('relocates an automatic block made unavailable by a new %s and preserves its identity', reason => {
    const value = input(), settings = structuredClone(value.settings); value.settings = settings
    if (reason === 'commitment') settings.commitments.push({ id: id(50), title: 'Arbeit', category: 'work', moduleId: null, startTime: '09:00', endTime: '10:00', schedule: { kind: 'once', date: '2026-11-12' } })
    if (reason === 'absence') settings.absences.push({ id: id(50), title: 'Abwesend', startDate: '2026-11-12', endDate: '2026-11-12', window: null })
    if (reason === 'day-override') settings.dayOverrides.push({ date: '2026-11-12', allowedWindows: [], preferredWindows: [], maxSelfStudyMinutes: 0 })
    const result = planAdaptiveWeek(value)
    expect(result.changes).toContainEqual(expect.objectContaining({ kind: 'move', before: expect.objectContaining({ id: id(102) }) }))
    expect(result.changes.every(change => change.kind === 'remove' || change.after.date !== '2026-11-12' || change.after.startTime >= '10:00' && reason === 'commitment')).toBe(true)
    expect(() => validateAdaptiveChanges(value, result.changes)).not.toThrow()
  })
  it('preserves manual and explicitly locked blocks even when availability conflicts', () => {
    const value = input(), settings = structuredClone(value.settings)
    value.settings = settings; value.lockedBlockIds = [id(102)]
    value.existingBlocks = [block(1, { date: '2026-11-12' }), automatic(2, { startTime: '11:00', endTime: '12:00' })]
    settings.absences.push({ id: id(50), title: 'Urlaub', startDate: '2026-11-12', endDate: '2026-11-12', window: null })
    const result = planAdaptiveWeek(value)
    expect(result.protectedConflicts.length).toBe(2)
    expect(result.changes.every(change => change.kind === 'add')).toBe(true)
  })
  it('reports insufficient time without increasing limits or planning in the past', () => {
    const value = input([session('skipped')]), settings = structuredClone(value.settings)
    value.settings = settings; settings.profile!.maxWeeklySelfStudyMinutes = 60
    const result = planAdaptiveWeek(value)
    expect(result.plan.unplannedMinutes).toBe(60)
    expect(result.changes).toEqual([])
    expect(result.needsAttention).toBe(true)
  })
  it('supports valid edits and rejects overlapping or past edits without mutating the original proposal', () => {
    const value = input([session('skipped')]), original = planAdaptiveWeek(value)
    const change = original.changes.find(change => change.kind === 'add')!
    if (change.kind === 'remove') throw new Error('fixture')
    const edited = editAdaptiveChange(original, change.after.proposalId, { ...change.after, date: '2026-11-13', startTime: '14:00', endTime: '15:00', goal: 'Weiterüben' })
    expect(edited.changes).not.toEqual(original.changes)
    expect(() => editAdaptiveChange(original, change.after.proposalId, { ...change.after, date: '2026-11-09' })).toThrow()
    expect(() => editAdaptiveChange(original, change.after.proposalId, { ...change.after, date: '2026-11-12', startTime: '09:30', endTime: '10:30' })).toThrow()
  })
  it('honors a break after actual interval-based learning and minute-only learning today', () => {
    for (const exact of [true, false]) {
      const spontaneous: StudySession = { ...session(), kind: 'spontaneous', planned: null, outcome: null,
        allocations: [allocation(1, { date: '2026-11-11', minutes: 30, startedAt: exact ? '2026-11-11T11:30:00.000Z' : null, endedAt: exact ? now : null })] }
      const value = input([spontaneous]); value.existingBlocks = []
      const settings = structuredClone(value.settings); value.settings = settings
      settings.profile!.days.forEach(day => { if (day.weekday !== 3) { day.allowedWindows = []; day.maxSelfStudyMinutes = 0 } })
      const result = planAdaptiveWeek(value)
      expect(result.changes.every(change => change.kind === 'remove' || change.after.startTime >= '13:10')).toBe(true)
    }
  })
  it.each(['2026-03-29', '2026-10-25'])('excludes ambiguous/nonexistent Europe/Berlin wall times on %s', day => {
    const value: AdaptiveInput = { ...fixture(), weekOf: day, planningInstant: `${day}T00:00:00.000Z`, sessions: [], existingBlocks: [] }
    const settings = structuredClone(value.settings); value.settings = settings
    settings.profile!.days.forEach(profileDay => { profileDay.allowedWindows = [{ startTime: '00:00', endTime: '06:00' }]; profileDay.maxSelfStudyMinutes = 240 })
    value.modules = [module(1, { examDate: null })]
    const result = planAdaptiveWeek(value)
    expect(result.plan.blocks.every(block => block.date === day && (block.endTime <= '02:00' || block.startTime >= '03:00'))).toBe(true)
    expect(() => validateAdaptiveChanges(value, result.changes)).not.toThrow()
  })
})
