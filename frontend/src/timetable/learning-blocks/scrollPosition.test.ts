import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { CalendarScrollPositions } from './scrollPosition'
import { resetLanguageForTests } from '../../i18n/language'

beforeEach(() => resetLanguageForTests('de'))
afterEach(() => resetLanguageForTests('en'))

describe('Stabile Kalender-Scrollposition', () => {
  it('beginnt eine erstmals geöffnete Woche bei 08:00 Uhr', () => {
    const viewport = { scrollTop: 0 }
    new CalendarScrollPositions().restore('2027-03-22', viewport)
    expect(viewport.scrollTop).toBe(384)
  })
  it('erhält frühere und spätere Positionen beim Wiederöffnen der Zeitleiste', () => {
    const positions = new CalendarScrollPositions()
    const viewport = { scrollTop: 0 }
    for (const top of [0, 48, 900]) {
      positions.remember('2027-03-22', top)
      positions.restore('2027-03-22', viewport)
      expect(viewport.scrollTop).toBe(top)
    }
  })
  it('merkt sich die Position je Woche und verwendet für neue Wochen 08:00', () => {
    const positions = new CalendarScrollPositions()
    const viewport = { scrollTop: 0 }
    positions.remember('2027-03-22', 600)
    positions.restore('2027-03-29', viewport)
    expect(viewport.scrollTop).toBe(384)
    positions.remember('2027-03-29', 750)
    positions.restore('2027-03-22', viewport)
    expect(viewport.scrollTop).toBe(600)
  })
})
