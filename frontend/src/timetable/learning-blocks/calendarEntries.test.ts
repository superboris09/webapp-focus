import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { calendarEntries } from './calendarEntries'
import { block, id, module } from '../planning/engine/fixtures'
import { resetLanguageForTests } from '../../i18n/language'

beforeEach(() => resetLanguageForTests('de'))
afterEach(() => resetLanguageForTests('en'))

describe('Gespeicherte, feste und vorgeschlagene Kalendereinträge', () => {
  const fixed = { occurrenceId: 'fixed/1', commitmentId: id(30), occurrenceDate: '2026-11-09', date: '2026-11-09', startTime: '09:30', endTime: '10:30', title: 'Arbeit' }
  const proposal = { proposalId: 'proposal/1', moduleId: id(1), date: '2026-11-09', startTime: '11:00', endTime: '12:00', goal: 'Kapitel 1' }
  it('sortiert alle Eintragsarten gemeinsam und hält Identitäten und Lernziele getrennt', () => {
    const saved = block()
    const result = calendarEntries('2026-11-09', [saved], [module()], [fixed], [proposal])
    expect(result.map(entry => entry.kind)).toEqual(['saved', 'commitment', 'proposal'])
    expect(result[2].goal).toBe('Kapitel 1')
    expect(new Set(result.map(entry => entry.key)).size).toBe(3)
    expect(saved).toEqual(block())
  })
  it('gibt überlappenden Terminen getrennte Spalten und angrenzenden Terminen die volle Breite', () => {
    const result = calendarEntries('2026-11-09', [block()], [module()], [fixed], [proposal])
    expect(result[0]).toMatchObject({ lane: 0, lanes: 2 })
    expect(result[1]).toMatchObject({ lane: 1, lanes: 2 })
    expect(result[2]).toMatchObject({ lane: 0, lanes: 1 })
    expect(calendarEntries('2026-11-09', [block()], [module()], [{ ...fixed, startTime: '10:00' }]).every(entry => entry.lanes === 1)).toBe(true)
  })
  it('filtert fremde Wochen und benennt verwaiste gespeicherte Blöcke weiterhin', () => {
    expect(calendarEntries('2026-11-16', [block()], [module()], [fixed], [proposal])).toEqual([])
    expect(calendarEntries('2026-11-09', [block()], [])[0].title).toBe('Gelöschtes Modul')
  })
})
