import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { validatePlan } from './validatePlan'
import { planWeek } from './planWeek'
import type { ProposedBlock } from './types'
import { block, fixture, id, module } from './fixtures'
import { resetLanguageForTests } from '../../../i18n/language'

beforeEach(() => resetLanguageForTests('de'))
afterEach(() => resetLanguageForTests('en'))

const proposal = (patch: Partial<ProposedBlock> = {}): ProposedBlock => ({ proposalId: 'proposal-1', moduleId: id(1), date: '2026-11-09', startTime: '09:00', endTime: '10:00', ...patch })

describe('Unabhängige Prüfung auch nach späteren Vorschlagsänderungen', () => {
  it('akzeptiert einen gültigen Plan und übersieht keine direkten Konflikte', () => {
    const input = fixture()
    expect(validatePlan(input, [proposal()])).toEqual([])
    expect(validatePlan(input, [proposal(), proposal({ proposalId: 'proposal-2', startTime: '09:30', endTime: '10:30' })]).map(v => v.code)).toContain('overlap')
  })
  it('erlaubt direkt angrenzende Blöcke nur ohne Mindestpause', () => {
    const input = fixture()
    const blocks = [proposal(), proposal({ proposalId: 'proposal-2', startTime: '10:00', endTime: '11:00' })]
    expect(validatePlan(input, blocks).map(v => v.code)).toContain('minimum-break')
    input.settings.profile.minimumBreakMinutes = 0
    expect(validatePlan(input, blocks)).toEqual([])
  })
  it('erkennt feste Verpflichtungen, Abwesenheiten, Vergangenheit und bestehende Lernblöcke', () => {
    const input = fixture()
    input.settings.commitments = [{ id: id(20), title: 'Arbeit', category: 'work', moduleId: null,
      startTime: '09:00', endTime: '10:00', schedule: { kind: 'once', date: '2026-11-09' } }]
    expect(validatePlan(input, [proposal()]).map(v => v.code)).toContain('unavailable')
    input.settings.commitments = []
    input.existingBlocks = [block()]
    expect(validatePlan(input, [proposal({ startTime: '10:00', endTime: '11:00' })]).map(v => v.code)).toContain('unavailable')
    input.existingBlocks = []
    input.settings.absences = [{ id: id(30), title: 'Urlaub', startDate: '2026-11-09', endDate: '2026-11-15', window: null }]
    expect(validatePlan(input, [proposal()]).map(v => v.code)).toContain('unavailable')
    input.settings.absences = []; input.planningInstant = '2026-11-09T10:00:00.000Z'
    expect(validatePlan(input, [proposal()]).map(v => v.code)).toContain('unavailable')
  })
  it('erkennt Tages- und Wochenlimits, Modulgrenzen, zu kurze Blöcke und überhöhten Bedarf', () => {
    const input = fixture()
    input.settings.profile.days[0].maxSelfStudyMinutes = 30
    input.settings.profile.maxWeeklySelfStudyMinutes = 30
    const codes = validatePlan(input, [proposal()]).map(v => v.code)
    expect(codes).toContain('daily-budget'); expect(codes).toContain('weekly-budget')
    expect(validatePlan(fixture(), [proposal({ endTime: '09:10' })]).map(v => v.code)).toContain('minimum-duration')
    expect(validatePlan(fixture(), [proposal({ endTime: '12:00' })]).map(v => v.code)).toContain('demand')
    const capped = fixture()
    capped.settings.profile.maxModulesPerDay = 1
    capped.modules.push(module(2)); capped.existingBlocks = [block(1, { moduleId: id(2), startTime: '12:00', endTime: '13:00' })]
    expect(validatePlan(capped, [proposal()]).map(v => v.code)).toContain('module-limit')
  })
  it('weist unbekannte Module, Prüfungstag, doppelte IDs, falsche Woche und ungültige Uhrzeiten zurück', () => {
    const input = fixture()
    expect(validatePlan(input, [proposal({ moduleId: id(999) })]).map(v => v.code)).toContain('module')
    input.modules[0].examDate = '2026-11-09'
    expect(validatePlan(input, [proposal()]).map(v => v.code)).toContain('exam-cutoff')
    expect(validatePlan(fixture(), [proposal(), proposal()]).map(v => v.code)).toContain('proposal-id')
    expect(validatePlan(fixture(), [proposal({ date: '2026-11-16' })]).map(v => v.code)).toContain('week')
    expect(validatePlan(fixture(), [proposal({ startTime: '24:00' })]).map(v => v.code)).toContain('time')
    expect(validatePlan(fixture(), [proposal({ endTime: '08:00' })]).map(v => v.code)).toContain('time')
  })
  it('weist einen manuell verfälschten Engine-Vorschlag zurück', () => {
    const input = fixture()
    const result = planWeek(input)
    result.blocks[0].startTime = '05:00'
    expect(validatePlan(input, result.blocks).length).toBeGreaterThan(0)
  })
})
