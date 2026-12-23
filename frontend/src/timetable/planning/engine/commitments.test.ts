import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { resolveCommitments } from './commitments'
import { fixture, id } from './fixtures'
import { resetLanguageForTests } from '../../../i18n/language'

beforeEach(() => resetLanguageForTests('de'))
afterEach(() => resetLanguageForTests('en'))

describe('Feste Verpflichtungen und Serienausnahmen', () => {
  it('löst einmalige und wöchentliche Termine mit inklusiven Gültigkeitsgrenzen auf', () => {
    const input = fixture()
    input.settings.commitments = [{ id: id(20), title: 'Vorlesung', category: 'lecture', moduleId: null,
      startTime: '09:00', endTime: '10:00', schedule: { kind: 'weekly', weekdays: [1, 3, 7], validFrom: '2026-11-11', validUntil: '2026-11-15' } },
    { id: id(21), title: 'Arbeit', category: 'work', moduleId: null, startTime: '12:00', endTime: '14:00', schedule: { kind: 'once', date: '2026-11-12' } }]
    const result = resolveCommitments(input.settings, input.weekOf)
    expect(result.map(entry => entry.date)).toEqual(['2026-11-11', '2026-11-12', '2026-11-15'])
    expect(new Set(result.map(entry => entry.occurrenceId)).size).toBe(3)
  })
  it('entfernt nur die ausgefallene Instanz und holt verschobene Instanzen aus der Vorwoche herein', () => {
    const input = fixture()
    input.settings.commitments = [{ id: id(20), title: 'Übung', category: 'group-exercise', moduleId: id(1),
      startTime: '09:00', endTime: '10:00', schedule: { kind: 'weekly', weekdays: [1], validFrom: null, validUntil: null } }]
    input.settings.commitmentExceptions = [{ id: id(30), commitmentId: id(20), occurrenceDate: '2026-11-09', kind: 'cancel' },
      { id: id(31), commitmentId: id(20), occurrenceDate: '2026-11-02', kind: 'replace', date: '2026-11-10', startTime: '14:00', endTime: '15:00' }]
    expect(resolveCommitments(input.settings, input.weekOf)).toMatchObject([{ occurrenceDate: '2026-11-02', date: '2026-11-10', startTime: '14:00' }])
    input.settings.commitmentExceptions[1] = { ...input.settings.commitmentExceptions[1], kind: 'replace', date: '2026-11-16', startTime: '14:00', endTime: '15:00' }
    expect(resolveCommitments(input.settings, input.weekOf)).toEqual([])
  })
  it.each([
    ['2026-12-28', '2027-01-01', 5], ['2028-02-28', '2028-02-29', 2], ['2027-03-22', '2027-03-28', 7],
  ])('erhält lokale Serientage an der Kalendergrenze %s', (week, date, weekday) => {
    const input = fixture()
    input.settings.commitments = [{ id: id(20), title: 'Hobby', category: 'hobby', moduleId: null,
      startTime: '09:00', endTime: '10:00', schedule: { kind: 'weekly', weekdays: [weekday as 1 | 2 | 3 | 4 | 5 | 6 | 7], validFrom: date, validUntil: date } }]
    expect(resolveCommitments(input.settings, week)).toMatchObject([{ date, startTime: '09:00' }])
  })
})
