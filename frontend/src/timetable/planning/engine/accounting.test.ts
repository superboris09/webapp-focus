import { afterEach, describe, expect, it, vi, beforeEach } from 'vitest'
import { calculateLearningTime, type LearningTimeInput } from './accounting'
import { allocation, block, id, now, session } from '../../sessions/fixtures'
import { applySessionCommand } from '../../sessions/commands'
import { resetLanguageForTests } from '../../../i18n/language'

beforeEach(() => resetLanguageForTests('de'))
afterEach(() => resetLanguageForTests('en'))

function input(): LearningTimeInput {
  return { weekOf: '2026-11-09', planningInstant: now, timeZone: 'Europe/Berlin', blocks: [], sessions: [], weeklyTargets: [{ moduleId: id(1), minutes: 180 }] }
}
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })
describe('Zentrale reine Ist-/Soll-Lernzeitbilanz', () => {
  it('unterscheidet 140 Minuten offenes Ziel von 80 zusätzlich einzuplanenden Minuten', () => {
    const value = input()
    value.sessions = [session()]
    value.blocks = [block(), block(2, { date: '2026-11-12' })]
    const result = calculateLearningTime(value)
    expect(result.modules[0]).toMatchObject({ confirmedActualMinutes: 40, futureReservedMinutes: 60, pastUnreportedMinutes: 0,
      openWeeklyGoalMinutes: 140, additionalPlanningMinutes: 80, conservativeLoadMinutes: 100, partialSessionCount: 1 })
    expect(result.days.find(day => day.date === '2026-11-09')?.confirmedActualMinutes).toBe(40)
  })
  it('rechnet beim abgeschlossenen 60-Minuten-Termin ausschließlich 45 tatsächliche Minuten an', () => {
    const value = input(), done = session('completed')
    done.allocations[0].minutes = 45
    value.blocks = [block()]; value.sessions = [done]
    expect(calculateLearningTime(value).modules[0]).toMatchObject({ confirmedActualMinutes: 45, futureReservedMinutes: 0,
      pastUnreportedMinutes: 0, openWeeklyGoalMinutes: 135, additionalPlanningMinutes: 135, completedSessionCount: 1 })
  })
  it('behält vergangene Termine als unbekannte Belastung statt bestätigter Lernleistung', () => {
    const value = input(); value.blocks = [block()]
    const result = calculateLearningTime(value)
    expect(result.modules[0]).toMatchObject({ confirmedActualMinutes: 0, pastUnreportedMinutes: 60, conservativeLoadMinutes: 60, openWeeklyGoalMinutes: 180, additionalPlanningMinutes: 180 })
    expect(result.warnings[0].code).toBe('feedback-open')
  })
  it('teilt einen laufenden Termin in noch reservierte und bereits unbekannte Zeit auf', () => {
    const value = input(); value.planningInstant = '2026-11-09T08:30:00.000Z'; value.blocks = [block()]
    expect(calculateLearningTime(value).modules[0]).toMatchObject({ confirmedActualMinutes: 0, futureReservedMinutes: 30, pastUnreportedMinutes: 30, conservativeLoadMinutes: 60, additionalPlanningMinutes: 150 })
  })
  it('ordnet Modulwechsel der tatsächlichen Lernleistung zu und erhält das ursprüngliche Ziel', () => {
    const value = input(), changed = session('changed'), before = structuredClone(changed)
    value.blocks = [block()]; value.sessions = [changed]
    value.weeklyTargets = [{ moduleId: id(1), minutes: 180 }, { moduleId: id(2), minutes: 120 }]
    const result = calculateLearningTime(value)
    expect(result.modules[0]).toMatchObject({ confirmedActualMinutes: 0, changedSessionCount: 1, additionalPlanningMinutes: 180 })
    expect(result.modules[1]).toMatchObject({ confirmedActualMinutes: 40, openWeeklyGoalMinutes: 80 })
    expect(changed).toEqual(before)
  })
  it('berücksichtigt Ausfälle, Teilerledigung, Mehrarbeit und spontanes Lernen ohne Doppelanrechnung', () => {
    const value = input(), skipped = session('skipped'), partial = session('partial', 2), spontaneous = { ...session('completed', 3), kind: 'spontaneous' as const, planned: null, outcome: null }
    partial.allocations[0].minutes = 90
    spontaneous.allocations[0].minutes = 120
    value.sessions = [skipped, partial, spontaneous]; value.blocks = [block(), block(2)]
    expect(calculateLearningTime(value).modules[0]).toMatchObject({ confirmedActualMinutes: 210, skippedSessionCount: 1, partialSessionCount: 1, openWeeklyGoalMinutes: 0, additionalPlanningMinutes: 0, conservativeLoadMinutes: 210 })
  })
  it('verrechnet Korrekturen nur in der aktuellen Revision und zählt keine Quittungen als Lernleistung', () => {
    const record = session(), first = applySessionCommand({ sessions: [], receipts: [] }, { commandId: record.commandId, expectedRevision: 0, session: record }, { planningInstant: now })
    const corrected = structuredClone(record); corrected.revision = 2; corrected.commandId = id(900); corrected.allocations[0].minutes = 25
    const next = applySessionCommand(first.state, { commandId: id(900), expectedRevision: 1, session: corrected }, { planningInstant: now })
    expect(calculateLearningTime({ ...input(), sessions: next.state.sessions }).confirmedActualMinutes).toBe(25)
    expect(() => calculateLearningTime({ ...input(), sessions: [record, corrected] })).toThrow(/Doppelte/)
  })
  it('unterscheidet unbekannte Wochenziele von null Minuten und erfindet keine Schätzung', () => {
    expect(calculateLearningTime({ ...input(), weeklyTargets: [{ moduleId: id(1), minutes: null }] }).modules[0]).toMatchObject({ targetMinutes: null, openWeeklyGoalMinutes: null, additionalPlanningMinutes: null })
    expect(calculateLearningTime({ ...input(), weeklyTargets: [{ moduleId: id(1), minutes: 0 }] }).modules[0].additionalPlanningMinutes).toBe(0)
    for (const minutes of [-1, NaN, 0.5]) expect(() => calculateLearningTime({ ...input(), weeklyTargets: [{ moduleId: id(1), minutes }] })).toThrow()
  })
  it('grenzt Wochen montags bis sonntags ab und zählt tatsächliche Arbeit nach ihrem erfassten Lerntag', () => {
    const value = input(), record = session()
    record.allocations = [allocation(1, { date: '2026-11-08', minutes: 30 }), allocation(2, { date: '2026-11-09', minutes: 40 })]
    value.sessions = [record]
    expect(calculateLearningTime(value).confirmedActualMinutes).toBe(40)
    const early = { ...value, weekOf: '2026-11-02' }
    expect(calculateLearningTime(early).confirmedActualMinutes).toBe(30)
  })
  it.each([
    ['2026-12-28', '2027-01-01', '2027-01-04T12:00:00.000Z'],
    ['2028-02-28', '2028-02-29', '2028-03-06T12:00:00.000Z'],
  ])('berücksichtigt Jahres- und Schaltjahrgrenze %s', (weekOf, date, planningInstant) => {
    const record = session(); record.createdAt = planningInstant; record.updatedAt = planningInstant; record.allocations[0].date = date
    expect(calculateLearningTime({ ...input(), weekOf, planningInstant, sessions: [record] }).confirmedActualMinutes).toBe(40)
  })
  it('verändert Ist-Tage bei späterer Änderung der Profilzeitzone nicht rückwirkend', () => {
    const record = session(); record.allocations[0] = allocation(1, { timeZone: 'America/Los_Angeles', date: '2026-11-08', minutes: 60,
      startedAt: '2026-11-09T06:00:00.000Z', endedAt: '2026-11-09T07:00:00.000Z' })
    expect(calculateLearningTime({ ...input(), sessions: [record], timeZone: 'Europe/Berlin' }).confirmedActualMinutes).toBe(0)
    expect(calculateLearningTime({ ...input(), sessions: [record], weekOf: '2026-11-02', timeZone: 'Europe/Berlin' }).confirmedActualMinutes).toBe(60)
  })
  it('liefert bei tief eingefrorenen Eingaben deterministische Ergebnisse ohne Uhrzeit- oder Speicherzugriff', () => {
    const value = { ...input(), sessions: [session()], blocks: [block()] }, before = structuredClone(value)
    function freeze(value: unknown) { if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value) } }
    freeze(value)
    const NativeDate = Date
    vi.stubGlobal('Date', class extends NativeDate { constructor(value?: string | number) { if (value === undefined) throw new Error('Keine implizite Uhrzeit'); super(value) } static now() { throw new Error('Kein Date.now') } })
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('Kein Zugriff') }, setItem: () => { throw new Error('Kein Zugriff') } })
    const first = calculateLearningTime(value)
    vi.stubEnv('TZ', 'Pacific/Honolulu')
    expect(calculateLearningTime(value)).toEqual(first)
    expect(value).toEqual(before)
  })
  it('hält Herkunft, Verständnis und Prozentfortschritt unabhängig von der Zeitbilanz', () => {
    const record = session(); record.feedback = { understanding: 5, moduleProgressPercent: null, note: 'Gut' }
    record.allocations[0].feedback = { understanding: 1, moduleProgressPercent: 90, note: 'Unsicher' }
    const source = block()
    expect(calculateLearningTime({ ...input(), sessions: [record], blocks: [source] }).confirmedActualMinutes).toBe(40)
    expect(source.source).toBe('manual')
    expect(record.allocations[0].feedback.moduleProgressPercent).toBe(90)
  })
})
