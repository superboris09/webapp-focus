import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { computeAvailability } from './availability'
import { prepareInput } from './input'
import { block, fixture, id } from './fixtures'
import { resetLanguageForTests } from '../../../i18n/language'

beforeEach(() => resetLanguageForTests('de'))
afterEach(() => resetLanguageForTests('en'))

describe('Freie Lernzeit und verbleibende Budgets', () => {
  it('zieht Verpflichtungen nur einmal ab, respektiert direkte Nachbarn und schützt bestehende Blöcke samt Pausen', () => {
    const input = fixture()
    input.settings.commitments = [20, 21].map(number => ({ id: id(number), title: 'Arbeit', category: 'work', moduleId: null,
      startTime: '11:00', endTime: '12:00', schedule: { kind: 'once', date: '2026-11-09' } }))
    input.existingBlocks = [block()]
    const result = computeAvailability(prepareInput(input))
    expect(result.days[0].free).toEqual([{ start: 610, end: 660 }, { start: 720, end: 1020 }])
    expect(result.days[0].dayBudget).toBe(180)
    expect(result.weeklyBudget).toBe(1140)
    expect(result.days[0].moduleIds).toEqual([id(1)])
  })
  it('lässt Abwesenheiten trotz Tagesausnahmen blockieren und berücksichtigt Teilabwesenheit', () => {
    const input = fixture()
    input.settings.dayOverrides = [{ date: '2026-11-09', allowedWindows: [{ startTime: '07:00', endTime: '20:00' }], preferredWindows: [], maxSelfStudyMinutes: 300 }]
    input.settings.absences = [{ id: id(30), title: 'Urlaub', startDate: '2026-11-09', endDate: '2026-11-09', window: null },
      { id: id(31), title: 'Termin', startDate: '2026-11-10', endDate: '2026-11-10', window: { startTime: '10:00', endTime: '15:00' } }]
    const result = computeAvailability(prepareInput(input))
    expect(result.days[0].free).toEqual([])
    expect(result.days[1].free).toEqual([{ start: 540, end: 600 }, { start: 900, end: 1020 }])
  })
  it('zählt vergangene und verwaiste Wochenblöcke gegen Budgets und Modulplätze', () => {
    const input = fixture()
    input.planningInstant = '2026-11-11T10:00:00.000Z'
    input.existingBlocks = [block(1, { moduleId: id(999) })]
    const result = computeAvailability(prepareInput(input))
    expect(result.days[0].free).toEqual([])
    expect(result.weeklyBudget).toBe(1140)
    expect(result.days[0].moduleIds).toEqual([id(999)])
    expect(result.days[2].free[0].start).toBe(660)
  })
  it('rundet den Planungszeitpunkt auf die nächste volle lokale Minute auf', () => {
    const input = fixture()
    input.planningInstant = '2026-11-09T08:30:00.001Z'
    expect(computeAvailability(prepareInput(input)).days[0].free[0].start).toBe(571)
  })
  it('ergänzt auf bereits überlasteten Tagen nichts und erhält die Originale', () => {
    const input = fixture()
    input.settings.profile.days[0].maxSelfStudyMinutes = 30
    input.existingBlocks = [block()]
    const before = structuredClone(input)
    const result = computeAvailability(prepareInput(input))
    expect(result.days[0].free).toEqual([])
    expect(result.warnings.some(warning => warning.code === 'existing-day-overload')).toBe(true)
    expect(input).toEqual(before)
  })
  it('respektiert Pausen über Mitternacht und die Grenze der Zielwoche', () => {
    const input = fixture()
    input.settings.profile.minimumBreakMinutes = 60
    input.settings.dayOverrides = [{ date: '2026-11-09', allowedWindows: [{ startTime: '00:00', endTime: '02:00' }], preferredWindows: [], maxSelfStudyMinutes: 120 }]
    input.planningInstant = '2026-11-08T20:00:00.000Z'
    input.existingBlocks = [block(1, { date: '2026-11-08', startTime: '23:00', endTime: '23:50' })]
    expect(computeAvailability(prepareInput(input)).days[0].free).toEqual([{ start: 50, end: 120 }])
  })
})
