import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { allocation, block, id, now, session } from './fixtures'
import { normalizeSessionFeedback, normalizeStudyAllocation, normalizeStudySession, normalizeStudySessions } from './validation'
import { sessionStatus } from './selectors'
import { resetLanguageForTests } from '../../i18n/language'

beforeEach(() => resetLanguageForTests('de'))
afterEach(() => resetLanguageForTests('en'))

const context = { planningInstant: now }
describe('Session-Modelle und unabhängige Statusregeln', () => {
  it.each(['completed', 'partial', 'skipped', 'changed'] as const)('validiert Ergebnis %s und erhält den ursprünglichen Termin', outcome => {
    const input = session(outcome), before = structuredClone(input)
    expect(normalizeStudySession(input, context)).toEqual(input)
    expect(input).toEqual(before)
    expect(sessionStatus(block(), [input], now, 'Europe/Berlin')).toBe(outcome)
  })
  it('leitet completed nicht aus der Dauer ab und erlaubt Mehrarbeit', () => {
    const completed = session('completed'), partial = session('partial')
    completed.allocations[0].minutes = 45
    partial.allocations[0].minutes = 90
    expect(normalizeStudySession(completed, context).outcome).toBe('completed')
    expect(normalizeStudySession(partial, context).outcome).toBe('partial')
  })
  it('kennt geplant, laufend und Rückmeldung offen ohne automatische Erledigung', () => {
    expect(sessionStatus(block(), [], '2026-11-09T07:00:00.000Z', 'Europe/Berlin')).toBe('planned')
    expect(sessionStatus(block(), [], '2026-11-09T08:30:00.000Z', 'Europe/Berlin')).toBe('in-progress')
    expect(sessionStatus(block(), [], '2026-11-09T09:00:00.000Z', 'Europe/Berlin')).toBe('feedback-open')
    expect(sessionStatus(block(), [], now, 'Europe/Berlin')).toBe('feedback-open')
  })
  it('validiert spontane Lernleistung ohne erfundenes geplantes Lernziel', () => {
    const input = { ...session(), kind: 'spontaneous', planned: null, outcome: null }
    expect(normalizeStudySession(input, context)).toMatchObject({ kind: 'spontaneous', planned: null, outcome: null })
    expect(() => normalizeStudySession({ ...input, allocations: [] }, context)).toThrow()
  })
  it('unterscheidet unbekanntes Feedback von 0 Prozent und verändert keine Lernminuten', () => {
    expect(normalizeSessionFeedback(undefined)).toBeNull()
    expect(normalizeSessionFeedback({})).toEqual({ understanding: null, moduleProgressPercent: null, note: '' })
    expect(normalizeSessionFeedback({ understanding: 5, moduleProgressPercent: 0 })).toMatchObject({ understanding: 5, moduleProgressPercent: 0 })
    const input = session(); input.allocations[0].feedback = { understanding: 1, moduleProgressPercent: 99, note: 'Noch unsicher' }
    expect(normalizeStudySession(input, context).allocations[0].minutes).toBe(40)
  })
  it.each([-1, 0, 1.5, NaN, Infinity, '40', null, 1501])('weist ungültige tatsächliche Minuten %s zurück', minutes => {
    expect(() => normalizeStudyAllocation({ ...allocation(), minutes }, context)).toThrow()
  })
  it.each([
    { moduleId: 'bad' }, { id: 'bad' }, { timeZone: '+02:00' }, { timeZone: 'Mars/Test' },
    { date: '2027-02-29' }, { date: '2026-11-12' }, { startedAt: 'bad' },
    { startedAt: '2026-11-09T08:00:00.000Z' }, { taskId: '' }, { materialId: 3 },
    { feedback: { understanding: 0 } }, { feedback: { moduleProgressPercent: 101 } },
  ])('weist ungültige Lernanteile zurück: %j', patch => {
    expect(() => normalizeStudyAllocation({ ...allocation(), ...patch }, context)).toThrow()
  })
  it('prüft bekannte Modulreferenzen ohne Repository, erlaubt aber historische Snapshot-Referenzen', () => {
    expect(() => normalizeStudyAllocation(allocation(), { ...context, moduleIds: [id(2)] })).toThrow(/Modul/)
    expect(normalizeStudySession(session('changed'), { ...context, moduleIds: [id(2)] }).planned?.moduleId).toBe(id(1))
  })
  it('verweigert widersprüchliche Ergebnisse und ungültige Revisionen/Zeitstempel', () => {
    for (const value of [
      { ...session(), outcome: 'done' }, { ...session(), outcome: 'skipped' }, { ...session(), outcome: 'changed' },
      { ...session(), allocations: [] }, { ...session(), revision: 0 }, { ...session(), commandId: '' },
      { ...session(), updatedAt: '2026-11-12T00:00:00.000Z' }, { ...session(), createdAt: '2026-11-12T00:00:00.000Z' },
    ]) expect(() => normalizeStudySession(value, context)).toThrow()
  })
  it('verhindert doppelte Sessions, Rückmeldungen, Aktionen und Lernanteile', () => {
    const first = session(), second = session('completed', 2)
    expect(() => normalizeStudySessions([first, first], context)).toThrow()
    if (second.kind === 'planned' && first.kind === 'planned') second.planned.blockId = first.planned.blockId
    expect(() => normalizeStudySessions([first, second], context)).toThrow()
    expect(() => normalizeStudySession({ ...first, allocations: [allocation(), allocation()] }, context)).toThrow()
    const third = session('completed', 3); third.commandId = first.commandId
    expect(() => normalizeStudySessions([first, third], context)).toThrow()
  })
  it('prüft echte UTC-Intervalle und erlaubt direkte Nachbarn', () => {
    const a = session(), b = session('completed', 2)
    a.allocations[0] = allocation(1, { minutes: 60, startedAt: '2026-11-09T08:00:00.000Z', endedAt: '2026-11-09T09:00:00.000Z' })
    b.allocations[0] = allocation(2, { minutes: 60, startedAt: '2026-11-09T09:00:00.000Z', endedAt: '2026-11-09T10:00:00.000Z' })
    expect(normalizeStudySessions([a, b], context)).toHaveLength(2)
    b.allocations[0].startedAt = '2026-11-09T08:30:00.000Z'; b.allocations[0].endedAt = '2026-11-09T09:30:00.000Z'
    expect(() => normalizeStudySessions([a, b], context)).toThrow(/überschneiden/)
  })
  it('berechnet Sommerzeit nach tatsächlicher verstrichener Zeit und verlangt Tagesanteile bei Mitternacht', () => {
    const spring = allocation(1, { date: '2027-03-28', minutes: 60, startedAt: '2027-03-28T00:30:00.000Z', endedAt: '2027-03-28T01:30:00.000Z' })
    expect(normalizeStudyAllocation(spring, { planningInstant: '2027-03-29T12:00:00.000Z' }).minutes).toBe(60)
    const fall = allocation(1, { date: '2027-10-31', minutes: 120, startedAt: '2027-10-31T00:30:00.000Z', endedAt: '2027-10-31T02:30:00.000Z' })
    expect(normalizeStudyAllocation(fall, { planningInstant: '2027-11-01T12:00:00.000Z' }).minutes).toBe(120)
    expect(() => normalizeStudyAllocation({ ...allocation(), minutes: 120, startedAt: '2026-11-09T22:00:00.000Z', endedAt: '2026-11-10T00:00:00.000Z' }, context)).toThrow(/Mitternacht/)
    expect(normalizeStudyAllocation({ ...allocation(), minutes: 60, startedAt: '2026-11-09T22:00:00.000Z', endedAt: '2026-11-09T23:00:00.000Z' }, context).minutes).toBe(60)
  })
})
