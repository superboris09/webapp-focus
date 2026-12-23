import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { prepareInput, PlanningInputError } from './input'
import { fixture } from './fixtures'
import { planWeek } from './planWeek'
import { resetLanguageForTests } from '../../../i18n/language'

beforeEach(() => resetLanguageForTests('de'))
afterEach(() => resetLanguageForTests('en'))

describe('Strikte Planungseingaben ohne stille Ersatzwerte', () => {
  it('verlangt Profil und expliziten Zeitpunkt und lehnt beschädigte Daten ab', () => {
    const input = fixture()
    expect(() => prepareInput({ ...input, settings: { ...input.settings, profile: null } })).toThrow(PlanningInputError)
    expect(() => prepareInput({ ...input, planningInstant: '' })).toThrow(PlanningInputError)
    expect(() => prepareInput({ ...input, weekOf: '2027-02-29' })).toThrow(PlanningInputError)
    input.settings.profile.timeZone = 'Invalid'
    expect(() => prepareInput(input)).toThrow(PlanningInputError)
  })
  it('lehnt doppelte Identitäten ab und schützt Kalendergrenzen', () => {
    const input = fixture()
    input.modules.push(input.modules[0])
    expect(() => prepareInput(input)).toThrow(/Doppelte/)
    input.modules.length = 1
    expect(() => prepareInput({ ...input, weekOf: '9999-12-31' })).toThrow(PlanningInputError)
  })
  it('plant in einer vollständig darstellbaren frühen Woche ohne den JavaScript-Jahr-0-bis-99-Fehler', () => {
    const input = fixture()
    input.weekOf = '0001-01-01'; input.planningInstant = '0001-01-01T00:00:00.000Z'
    input.settings.profile.timeZone = 'UTC'; input.modules[0].examDate = null
    expect(planWeek(input).proposedMinutes).toBe(120)
  })
})
