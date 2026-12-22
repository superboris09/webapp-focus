import { afterEach, describe, expect, it, vi, beforeEach } from 'vitest'
import { createPlanningClock } from './clock'
import { contains } from './intervals'
import { resetLanguageForTests } from '../../../i18n/language'

beforeEach(() => resetLanguageForTests('de'))
afterEach(() => resetLanguageForTests('en'))

afterEach(() => vi.unstubAllEnvs())
describe('Expliziter Planungszeitpunkt und Profilzeitzone', () => {
  it.each([
    ['Europe/Berlin', '2027-03-27T23:30:00.000Z', '2027-03-28', 30],
    ['America/Los_Angeles', '2027-03-28T01:00:00.000Z', '2027-03-27', 1080],
    ['Pacific/Kiritimati', '2027-03-27T12:30:00.000Z', '2027-03-28', 150],
  ])('berechnet den lokalen Tag in %s unabhängig vom Host', (zone, instant, date, minute) => {
    vi.stubEnv('TZ', 'Pacific/Honolulu')
    const clock = createPlanningClock(zone, instant)
    expect(clock.today).toBe(date)
    expect(clock.earliestMinute).toBe(minute)
  })
  it.each(['2027-03-28', '2027-10-31'])('spart nicht existierende und mehrdeutige Minuten am %s aus', date => {
    const clock = createPlanningClock('Europe/Berlin', `${date}T00:00:00.000Z`)
    const windows = clock.safeWindows(date)
    expect(contains(windows, { start: 120, end: 150 })).toBe(false)
    expect(contains(windows, { start: 600, end: 660 })).toBe(true)
    expect(contains(windows, { start: 60, end: 240 })).toBe(false)
  })
  it('berücksichtigt tatsächliche Pausendauer über den Sommerzeitsprung', () => {
    const clock = createPlanningClock('Europe/Berlin', '2027-03-27T20:00:00.000Z')
    const barriers = clock.learningBarriers([{ date: '2027-03-28', startTime: '01:00', endTime: '01:50' }], 30)
    const free = clock.safeWindows('2027-03-28', barriers)
    expect(contains(free, { start: 180, end: 190 })).toBe(false)
    expect(contains(free, { start: 200, end: 240 })).toBe(true)
  })
  it('schützt vorhandene Termine mit mehrdeutigen Uhrzeiten konservativ', () => {
    const clock = createPlanningClock('Europe/Berlin', '2027-10-30T12:00:00.000Z')
    const barrier = clock.learningBarriers([{ date: '2027-10-31', startTime: '02:10', endTime: '02:50' }], 30)
    const free = clock.safeWindows('2027-10-31', barrier)
    expect(contains(free, { start: 180, end: 190 })).toBe(false)
    expect(contains(free, { start: 210, end: 240 })).toBe(true)
  })
})
