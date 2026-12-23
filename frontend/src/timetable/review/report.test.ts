import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { weeklyReport } from './report'
import { recommendCarryover } from './recommend'
import { buildGoalSnapshot } from './goals'
import { reportInput, nextInput, reference, reportNow } from './testFixtures'
import { block, id, module } from '../planning/engine/fixtures'
import { allocation, session } from '../sessions/fixtures'
import { applySessionCommand } from '../sessions/commands'
import { planWeek } from '../planning/engine/planWeek'
import { resetLanguageForTests } from '../../i18n/language'

beforeEach(() => resetLanguageForTests('de'))
afterEach(() => resetLanguageForTests('en'))

describe('Historical weekly report', () => {
  it.each([[360, true, 0, 100], [240, false, 120, 67], [0, false, 360, 0]] as const)('reports %i confirmed minutes with an immutable original goal', (actual, achieved, open, percentage) => {
    const input = reportInput(actual), before = structuredClone(input)
    const report = weeklyReport(input)
    expect(report.modules[0]).toMatchObject({ originalTargetMinutes: 360, confirmedActualMinutes: actual, achieved, openMinutes: open, percentage })
    expect(report.actualMinutes).toBe(actual); expect(input).toEqual(before)
  })
  it.each([null, 'missing'] as const)('never substitutes current settings for an unknown reference: %s', kind => {
    const input = reportInput(240, null)
    if (kind === 'missing') input.document.weeklyGoalSnapshots = []
    const report = weeklyReport(input)
    expect(report.modules[0]).toMatchObject({ originalTargetMinutes: null, openMinutes: null, percentage: null, achieved: null })
    expect(report.actualMinutes).toBe(240)
  })
  it('does not change the reference when current module names or goals change', () => {
    const input = reportInput(), report = weeklyReport(input)
    input.modules = [module(1, { name: 'Neuer Modulname' })]
    expect(weeklyReport(input)).toEqual(report)
    expect(report.modules[0].name).toBe('TM3')
  })
  it('does not credit planned unreported minutes and identifies the missing feedback', () => {
    const input = reportInput(0); input.document.sessions = []; input.document.sessionHistory = []; input.document.sessionReceipts = []
    const report = weeklyReport(input)
    expect(report.actualMinutes).toBe(0)
    expect(report.missingFeedbackCount).toBe(1)
    expect(report.modules[0]).toMatchObject({ confirmedActualMinutes: 0, completedSessionCount: 0, skippedSessionCount: 0, pastUnreportedMinutes: 60 })
  })
  it('assigns spontaneous learning and a module switch to the actual module', () => {
    const input = reportInput(), reported = input.document.sessions[0]
    if (reported.kind !== 'planned') throw new Error('fixture')
    reported.outcome = 'changed'; reported.allocations[0].moduleId = id(2)
    input.document.sessions.push({ ...session(), id: id(333), commandId: id(444), kind: 'spontaneous', planned: null, outcome: null,
      allocations: [allocation(9, { date: '2026-11-04', moduleId: id(2), minutes: 90 })], createdAt: reportNow, updatedAt: reportNow })
    const report = weeklyReport(input)
    expect(report.modules.find(value => value.moduleId === id(1))).toMatchObject({ confirmedActualMinutes: 0, changedSessionCount: 1 })
    expect(report.modules.find(value => value.moduleId === id(2))).toMatchObject({ confirmedActualMinutes: 330, spontaneousCount: 1, originalTargetMinutes: null })
    expect(report.actualMinutes).toBe(330)
  })
  it('counts only the effective correction while retaining the untouched audit versions', () => {
    const input = reportInput(), previous = structuredClone(input.document.sessions[0]), correction = structuredClone(previous)
    correction.commandId = id(666); correction.revision = 2; correction.allocations[0].minutes = 300
    const applied = applySessionCommand({ sessions: input.document.sessions, receipts: input.document.sessionReceipts }, { commandId: correction.commandId, expectedRevision: 1, session: correction }, { planningInstant: reportNow })
    input.document.sessions = applied.state.sessions
    input.document.sessionHistory.push({ documentRevision: 2, session: correction })
    expect(weeklyReport(input).actualMinutes).toBe(300)
    expect(input.document.sessionHistory[0].session).toEqual(previous)
  })
  it('reports multiple modules with distinct targets and explicit zero separately', () => {
    const input = reportInput()
    input.document.weeklyGoalSnapshots[0].targets.push({ moduleId: id(2), minutes: 0 }, { moduleId: id(3), minutes: 90 })
    const report = weeklyReport(input)
    expect(report.modules.find(value => value.moduleId === id(2))).toMatchObject({ originalTargetMinutes: 0, achieved: true, percentage: null })
    expect(report.modules.find(value => value.moduleId === id(3))).toMatchObject({ originalTargetMinutes: 90, achieved: false, openMinutes: 90 })
  })
  it('keeps understanding subjective and ignores contradictory legacy skipped feedback', () => {
    const input = reportInput(0)
    input.document.sessions[0].feedback = { understanding: 3, moduleProgressPercent: null, note: 'Alt' }
    expect(weeklyReport(input).modules[0]).toMatchObject({ understanding: [], inconsistentFeedbackCount: 1 })
    const learned = reportInput()
    learned.document.sessions[0].feedback = { understanding: 3, moduleProgressPercent: null, note: 'Weiterüben' }
    expect(weeklyReport(learned).modules[0].understanding).toEqual([{ sessionId: learned.document.sessions[0].id, value: 3, note: 'Weiterüben' }])
    expect(weeklyReport(learned).actualMinutes).toBe(240)
  })
  it.each([['2026-11-08T22:59:59.999Z', 'current'], ['2026-11-08T23:00:00.000Z', 'completed'], ['2026-11-01T22:59:59.999Z', 'future']] as const)('determines the week state at the Berlin boundary %s', (instant, state) => {
    const input = reportInput(0); input.planningInstant = instant; input.document.sessions = []
    expect(weeklyReport(input).state).toBe(state)
  })
  it.each(['2026-03-23', '2026-10-19', '2026-12-28'])('supports DST and year boundary weeks beginning %s', week => {
    const input = reportInput(0); input.weekOf = week; input.planningInstant = '2027-01-04T08:00:00.000Z'; input.document.blocks = []; input.document.sessions = []
    input.document.weeklyGoalSnapshots = [{ ...reference(), weekStart: week, createdAt: `${week}T08:00:00.000Z` }]
    expect(weeklyReport(input)).toMatchObject({ weekStart: week, state: 'completed', actualMinutes: 0 })
  })
  it('retains a historical snapshot timezone after the profile timezone changes', () => {
    const input = reportInput(0); input.planningInstant = '2026-11-08T23:30:00.000Z'; input.document.sessions = []; input.timeZone = 'America/New_York'
    expect(weeklyReport(input)).toMatchObject({ timeZone: 'Europe/Berlin', state: 'completed' })
  })
  it('projects exact learning into the historical reference timezone rather than the recorded local day', () => {
    const input = reportInput()
    input.document.sessions[0].allocations = [allocation(1, { date: '2026-11-02', timeZone: 'Asia/Tokyo', minutes: 60, startedAt: '2026-11-01T15:00:00.000Z', endedAt: '2026-11-01T16:00:00.000Z' })]
    expect(weeklyReport(input).actualMinutes).toBe(0)
    expect(weeklyReport({ ...input, weekOf: '2026-10-26' }).actualMinutes).toBe(60)
  })
  it('splits an exact interval at the local weekly boundary without double credit', () => {
    const input = reportInput()
    input.document.sessions[0].allocations = [allocation(1, { date: '2026-11-02', timeZone: 'Asia/Tokyo', minutes: 60, startedAt: '2026-11-01T22:30:30.000Z', endedAt: '2026-11-01T23:30:30.000Z' })]
    expect(weeklyReport(input).actualMinutes).toBe(30.5)
    expect(weeklyReport({ ...input, weekOf: '2026-10-26' }).actualMinutes).toBe(29.5)
  })
  it('keeps the report and next-week engine consistent across timezones and fractional daily budgets', () => {
    const input = reportInput(), next = nextInput()
    input.document.sessions[0].allocations = [allocation(1, { date: '2026-11-09', timeZone: 'Asia/Tokyo', minutes: 60, startedAt: '2026-11-08T22:30:30.000Z', endedAt: '2026-11-08T23:30:30.000Z' })]
    const plan = planWeek({ ...next, sessions: input.document.sessions })
    expect(weeklyReport(input).actualMinutes).toBe(29.5)
    expect(plan.modules[0].actualMinutes).toBe(30.5)
    next.settings.profile.days[0].maxSelfStudyMinutes = 60
    const limited = planWeek({ ...next, sessions: input.document.sessions })
    const proposed = limited.blocks.filter(block => block.date === '2026-11-09').reduce((sum, block) => sum + Number(block.endTime.slice(0, 2)) * 60 + Number(block.endTime.slice(3)) - Number(block.startTime.slice(0, 2)) * 60 - Number(block.startTime.slice(3)), 0)
    expect(proposed + 30.5).toBeLessThanOrEqual(60)
  })
  it('does not treat a late-created reference as an original historical goal', () => {
    const input = reportInput(); input.document.weeklyGoalSnapshots[0].createdAt = reportNow
    expect(weeklyReport(input).snapshot).toBeNull()
    expect(weeklyReport(input).modules[0].percentage).toBeNull()
  })
  it('counts archived unreported blocks only if they were not canceled before their end', () => {
    const input = reportInput(0); input.document.sessions = []; input.document.blocks = []
    input.document.archivedBlocks = [{ block: block(1, { date: '2026-11-03' }), archivedAt: '2026-11-03T07:00:00.000Z', reason: 'deleted' }]
    expect(weeklyReport(input).missingFeedbackCount).toBe(0)
    input.document.archivedBlocks[0].archivedAt = reportNow
    expect(weeklyReport(input).missingFeedbackCount).toBe(1)
  })
  it('refuses duplicate effective sessions rather than double counting them', () => {
    const input = reportInput(); input.document.sessions.push(input.document.sessions[0])
    expect(() => weeklyReport(input)).toThrow(/Doppelte/)
  })
})

describe('Snapshots and conservative next-week recommendations', () => {
  it('captures a current/future reference with source revisions without mutating settings', () => {
    const input = nextInput(), document = reportInput().document, before = structuredClone(input)
    const snapshot = buildGoalSnapshot(input, document, { id: id(910), now: reportNow, sourcePlanningRevision: 2, kind: 'explicit', referenceId: id(911) })
    expect(snapshot).toMatchObject({ weekStart: '2026-11-09', timeZone: 'Europe/Berlin', sourceActivityRevision: 1, sourcePlanningRevision: 2, targets: [{ moduleId: id(1), minutes: 120 }] })
    expect(input).toEqual(before)
    expect(buildGoalSnapshot({ ...input, weekOf: '2026-10-26' }, document, { id: id(910), now: reportNow, sourcePlanningRevision: 2, kind: 'explicit', referenceId: id(911) })).toBeUndefined()
  })
  it('recommends a limited share of 120 missing minutes using the existing planner', () => {
    const report = reportInput(), nextWeek = nextInput(), before = structuredClone(report.document)
    const recommendation = recommendCarryover({ report, nextWeek })
    expect(recommendation.targets).toEqual([{ moduleId: id(1), minutes: 60, sourceTargetMinutes: 360, sourceActualMinutes: 240, unreportedMinutes: 0, baseTargetMinutes: 120 }])
    expect(report.document).toEqual(before)
  })
  it('recommends only the share that fits after normal goals and existing future reservations', () => {
    const report = reportInput(), nextWeek = nextInput()
    nextWeek.settings.profile.maxWeeklySelfStudyMinutes = 150
    nextWeek.existingBlocks = [block(5, { date: '2026-11-09' })]
    const result = recommendCarryover({ report, nextWeek })
    expect(result.targets[0]?.minutes).toBe(30)
  })
  it('does not add backlog if normal goals already exceed capacity', () => {
    const nextWeek = nextInput(); nextWeek.settings.profile.maxWeeklySelfStudyMinutes = 60
    expect(recommendCarryover({ report: reportInput(), nextWeek }).targets).toEqual([])
  })
  it('does not use an existing overloaded reservation as evidence that additional load fits', () => {
    const nextWeek = nextInput(); nextWeek.settings.profile.maxWeeklySelfStudyMinutes = 150
    nextWeek.existingBlocks = [block(8, { date: '2026-11-09', startTime: '09:00', endTime: '12:00' })]
    expect(recommendCarryover({ report: reportInput(), nextWeek }).targets).toEqual([])
  })
  it('does not treat over-reservations beyond a known remaining effort as capacity for extra goals', () => {
    const nextWeek = nextInput()
    nextWeek.existingBlocks = [block(8, { date: '2026-11-10', startTime: '09:00', endTime: '12:00' })]
    nextWeek.settings.moduleDemands[0] = { ...nextWeek.settings.moduleDemands[0], remainingMinutes: 120, estimateSource: 'user', estimateUpdatedAt: reportNow }
    expect(recommendCarryover({ report: reportInput(), nextWeek }).targets).toEqual([])
  })
  it('keeps a valid historical report available at the upper supported year boundary', () => {
    const report = reportInput(0), nextWeek = nextInput()
    report.weekOf = '9999-12-20'; report.planningInstant = '9999-12-27T08:00:00.000Z'; report.document.blocks = []; report.document.sessions = []
    report.document.weeklyGoalSnapshots = [{ ...reference(), weekStart: report.weekOf, createdAt: '9999-12-20T08:00:00.000Z' }]
    nextWeek.planningInstant = report.planningInstant
    expect(weeklyReport(report).state).toBe('completed')
    expect(recommendCarryover({ report, nextWeek }).targets).toEqual([])
  })
  it('respects absences, daily limits and minimum block duration', () => {
    const nextWeek = nextInput()
    nextWeek.settings.absences.push({ id: id(55), title: 'Urlaub', startDate: '2026-11-09', endDate: '2026-11-15', window: null })
    expect(recommendCarryover({ report: reportInput(), nextWeek }).targets).toEqual([])
  })
  it('does not turn missing feedback into a certain backlog', () => {
    const report = reportInput(); report.document.blocks.push(block(2, { date: '2026-11-05', startTime: '09:00', endTime: '11:00' }))
    const recommendation = recommendCarryover({ report, nextWeek: nextInput() })
    expect(recommendation.targets).toEqual([])
    expect(recommendation.messages.join(' ')).toContain('Rückmeldungen')
  })
  it.each(['unknown', 'current', 'old-following-week', 'achieved'] as const)('does not propose an unreliable transfer: %s', kind => {
    const report = reportInput(kind === 'achieved' ? 360 : 240), nextWeek = nextInput()
    if (kind === 'unknown') report.document.weeklyGoalSnapshots = []
    if (kind === 'current') { report.planningInstant = '2026-11-08T12:00:00.000Z'; report.document.sessions = [] }
    if (kind === 'old-following-week') nextWeek.planningInstant = '2026-11-16T07:00:00.000Z'
    expect(recommendCarryover({ report, nextWeek }).targets).toEqual([])
  })
})
