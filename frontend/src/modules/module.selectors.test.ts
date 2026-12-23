import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { upcomingExams } from './module.selectors.ts'
import type { StudyModule } from './module.types.ts'

beforeEach(() => { (globalThis as { __focusLanguage?: 'de' | 'en' }).__focusLanguage = 'de' })
afterEach(() => { (globalThis as { __focusLanguage?: 'de' | 'en' }).__focusLanguage = 'en' })

function module(id: string, examDate: string | null): StudyModule {
  return { id, examDate, name: id, creditPoints: 5, examAttempt: 1, difficulty: 'medium',
    createdAt: '2026-11-10T12:00:00.000Z', updatedAt: '2026-11-10T12:00:00.000Z' }
}

describe('Kommende Prüfungen nach lokalen Kalendertagen', () => {
  it('sortiert chronologisch und lässt vergangene oder fehlende Termine aus der Prüfungsübersicht', () => {
    const modules = [module('Später', '2027-03-03'), module('Ohne', null), module('Gestern', '2027-02-27'),
      module('Heute', '2027-02-28'), module('Morgen', '2027-03-01')]
    const copy = structuredClone(modules)
    const exams = upcomingExams(modules, new Date(2027, 1, 28, 23, 59))
    assert.deepEqual(exams.map(exam => [exam.module.name, exam.daysRemaining]), [['Heute', 0], ['Morgen', 1], ['Später', 3]])
    assert.deepEqual(modules, copy)
    assert.equal(exams[0].module, modules[3])
  })

  it('behandelt Monats-, Jahres- und Schaltjahrgrenzen', () => {
    for (const [today, exam] of [
      [new Date(2027, 11, 31), '2028-01-01'], [new Date(2028, 1, 28), '2028-02-29'],
      [new Date(2028, 1, 29), '2028-03-01'],
    ] as const) assert.equal(upcomingExams([module('Test', exam)], today)[0].daysRemaining, 1)
  })

  it('liefert einen leeren Zustand ohne kommende Prüfungen', () => {
    assert.deepEqual(upcomingExams([], new Date(2027, 1, 28)), [])
    assert.deepEqual(upcomingExams([module('Ohne', null), module('Vergangen', '2027-01-01')], new Date(2027, 1, 28)), [])
  })

  it('sortiert gleiche Termine stabil nach Modulnamen', () => {
    assert.deepEqual(upcomingExams([module('Zoologie', '2027-02-28'), module('Biologie', '2027-02-28')],
      new Date(2027, 1, 28)).map(exam => exam.module.name), ['Biologie', 'Zoologie'])
  })

  it('verwendet lokale Tage in verschiedenen Zeitzonen und zählt trotz Sommerzeit ganze Kalendertage', () => {
    const url = new URL('./module.selectors.ts', import.meta.url).href
    const cases = [
      ['Europe/Berlin', '2027-03-27T23:30:00Z', '2027-03-29', '2027-03-28', 1],
      ['Europe/Berlin', '2027-10-30T22:30:00Z', '2027-11-01', '2027-10-31', 1],
      ['America/Los_Angeles', '2027-03-01T01:00:00Z', '2027-03-01', '2027-02-28', 1],
      ['Pacific/Kiritimati', '2027-02-28T12:30:00Z', '2027-03-01', '2027-03-01', 0],
    ] as const
    for (const [zone, now, examDate, today, days] of cases) {
      const source = `import {localCalendarDate, upcomingExams} from ${JSON.stringify(url)};
        const now = new Date(${JSON.stringify(now)});
        console.log(JSON.stringify([localCalendarDate(now), upcomingExams([{examDate:${JSON.stringify(examDate)},name:'Test'}], now)[0].daysRemaining]));`
      const result = execFileSync(process.execPath, ['--input-type=module', '-e', source], { encoding: 'utf8', env: { ...process.env, TZ: zone } })
      assert.deepEqual(JSON.parse(result), [today, days], zone)
    }
  })
})
