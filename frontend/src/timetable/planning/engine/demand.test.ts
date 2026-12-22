import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { calculateDemand } from './demand'
import { prepareInput } from './input'
import { block, fixture, timestamp } from './fixtures'
import { resetLanguageForTests } from '../../../i18n/language'

beforeEach(() => resetLanguageForTests('de'))
afterEach(() => resetLanguageForTests('en'))

describe('Wochenbedarf ohne erfundene Lernstunden', () => {
  it('verwendet ein Wochenziel ohne Restaufwand und zieht vorhandene Wochenblöcke ab', () => {
    const input = fixture()
    input.modules[0].examDate = null
    input.existingBlocks = [block()]
    expect(calculateDemand(prepareInput(input)).modules[0]).toMatchObject({ requestedMinutes: 120, existingMinutes: 60, creditedMinutes: 60, additionalNeededMinutes: 60, demandSource: 'weekly-target' })
  })
  it('verteilt Restaufwand auf verbleibende Wochen, ohne Fortschritt doppelt anzurechnen', () => {
    const input = fixture()
    input.modules[0].examDate = '2026-11-23'
    Object.assign(input.settings.moduleDemands[0], { weeklyTargetMinutes: null, remainingMinutes: 600, progressPercent: 75, estimateSource: 'user', estimateUpdatedAt: timestamp })
    expect(calculateDemand(prepareInput(input)).modules[0]).toMatchObject({ requestedMinutes: 300, additionalNeededMinutes: 300, demandSource: 'remaining-effort' })
    input.settings.moduleDemands[0].weeklyTargetMinutes = 90
    expect(calculateDemand(prepareInput(input)).modules[0].requestedMinutes).toBe(90)
  })
  it('unterscheidet unbekannten Bedarf von ausdrücklich null Minuten', () => {
    const input = fixture()
    input.settings.moduleDemands[0].weeklyTargetMinutes = null
    const unknown = calculateDemand(prepareInput(input))
    expect(unknown.modules[0].demandSource).toBe('unknown')
    expect(unknown.warnings.some(warning => warning.code === 'missing-demand')).toBe(true)
    input.settings.moduleDemands[0].weeklyTargetMinutes = 0
    expect(calculateDemand(prepareInput(input)).warnings).toEqual([])
    Object.assign(input.settings.moduleDemands[0], { remainingMinutes: 0, estimateSource: 'user', estimateUpdatedAt: timestamp, weeklyTargetMinutes: 120 })
    const zero = calculateDemand(prepareInput(input))
    expect(zero.modules[0].requestedMinutes).toBe(0)
    expect(zero.warnings.some(warning => warning.code === 'weekly-target-capped')).toBe(true)
  })
  it('verlangt für Restaufwand ohne Prüfung ein Wochenziel und erhält unbekannte Werte', () => {
    const input = fixture()
    input.modules[0].examDate = null
    Object.assign(input.settings.moduleDemands[0], { weeklyTargetMinutes: null, remainingMinutes: 600, estimateSource: 'user', estimateUpdatedAt: timestamp })
    expect(calculateDemand(prepareInput(input)).warnings[0].code).toBe('missing-demand')
    expect(input.settings.moduleDemands[0].progressPercent).toBeNull()
  })
  it.each(['2026-11-08', '2026-11-09'])('erzeugt am/nach Prüfungstermin %s keinen neuen Bedarf', examDate => {
    const input = fixture()
    input.modules[0].examDate = examDate
    input.existingBlocks = [block()]
    const result = calculateDemand(prepareInput(input))
    expect(result.modules[0]).toMatchObject({ requestedMinutes: 0, creditedMinutes: 0, existingMinutes: 60, demandSource: 'excluded' })
    expect(result.warnings.map(warning => warning.code)).toContain('exam-cutoff')
  })
  it('zählt Blöcke außerhalb der Zielwoche nicht zum Wochenziel', () => {
    const input = fixture()
    input.existingBlocks = [block(1, { date: '2026-11-08' }), block(2, { date: '2026-11-16' })]
    expect(calculateDemand(prepareInput(input)).modules[0].existingMinutes).toBe(0)
  })
})
