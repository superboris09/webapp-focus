import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { fixture } from './fixtures'
import { planWeek } from './planWeek'
import { summarizePlan } from './summarizePlan'
import { resetLanguageForTests } from '../../../i18n/language'

beforeEach(() => resetLanguageForTests('de'))
afterEach(() => resetLanguageForTests('en'))

describe('Gemeinsame Diagnose für erzeugte und bearbeitete Pläne', () => {
  it('erhält alle Bilanzen eines vollständigen Engine-Ergebnisses', () => {
    const input = fixture(), generated = planWeek(input)
    expect(summarizePlan(input, generated.blocks)).toEqual(generated)
  })
  it('berechnet offene Minuten ohne neue Blöcke zuzuteilen und ohne irreführende Heuristikbehauptung', () => {
    const input = fixture(), generated = planWeek(input)
    const before = structuredClone(generated)
    const summary = summarizePlan(input, generated.blocks.slice(1))
    expect(summary.proposedMinutes).toBe(60)
    expect(summary.unplannedMinutes).toBe(60)
    expect(summary.blocks).toHaveLength(1)
    expect(summary.bottlenecks.some(item => item.message.includes('bearbeiteten Vorschau'))).toBe(true)
    expect(generated).toEqual(before)
  })
  it('gibt auch über den Zusammenfassungs-Einstieg keine ungültigen Blöcke als gültigen Plan aus', () => {
    const input = fixture(), generated = planWeek(input)
    expect(() => summarizePlan(input, [{ ...generated.blocks[0], startTime: '03:00' }])).toThrow(/Planungsfehler/)
  })
})
