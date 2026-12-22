import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { reportInput } from './testFixtures'
import { weeklyReport } from './report'
import { allMissingFeedback, documentedWeeklyGoal } from './progressPresentation'
import ProgressSummary from './ProgressSummary'
import { block, id } from '../planning/engine/fixtures'
import { resetLanguageForTests } from '../../i18n/language'

beforeEach(() => resetLanguageForTests('de'))
afterEach(() => resetLanguageForTests('en'))

describe('Kompakter Fortschritt aus bestehenden Wochenberichten', () => {
  it('zeigt bestätigte Lernzeit und dokumentierte Ziele ohne neue Quote', () => {
    const report = weeklyReport(reportInput())
    expect(documentedWeeklyGoal(report)).toEqual({ minutes: 360, partial: false })
    const html = renderToStaticMarkup(createElement(ProgressSummary, { report, allMissingCount: 7 }))
    for (const text of ['240 Minuten', '360 Minuten', 'diese Woche', 'insgesamt:', 'alle Wochen']) expect(html).toContain(text)
    expect(html).not.toContain('%')
  })
  it.each(['missing', 'null'] as const)('erfindet ohne bekanntes Ziel keine Erfolgsquote: %s', kind => {
    const input = reportInput(240, null)
    if (kind === 'missing') input.document.weeklyGoalSnapshots = []
    const report = weeklyReport(input)
    expect(documentedWeeklyGoal(report).minutes).toBeNull()
    const html = renderToStaticMarkup(createElement(ProgressSummary, { report, allMissingCount: 0 }))
    expect(html).toContain('Kein Wochenziel festgelegt')
    expect(html).toContain('240 Minuten')
    expect(html).not.toContain('%')
  })
  it('unterscheidet ein ausdrücklich gesetztes Nullziel von einem fehlenden Ziel', () => {
    const report = weeklyReport(reportInput(0, 0))
    expect(documentedWeeklyGoal(report)).toEqual({ minutes: 0, partial: false })
    expect(renderToStaticMarkup(createElement(ProgressSummary, { report, allMissingCount: 0 }))).not.toContain('Kein Wochenziel festgelegt')
  })
  it('kennzeichnet eine teilweise bekannte Zielsumme', () => {
    const input = reportInput()
    input.document.weeklyGoalSnapshots[0].targets.push({ moduleId: id(2), minutes: null, name: 'Ohne Ziel' })
    const report = weeklyReport(input)
    expect(documentedWeeklyGoal(report)).toEqual({ minutes: 360, partial: true })
    expect(renderToStaticMarkup(createElement(ProgressSummary, { report, allMissingCount: 0 }))).toContain('Teilzielsumme')
  })
  it('unterscheidet die ausgewählte Woche von allen Wochen und erhält Archiv-/Zukunftsregeln', () => {
    const input = reportInput()
    input.document.blocks.push(block(2, { date: '2026-11-03' }), block(3, { date: '2026-10-27' }), block(4, { date: '2026-11-12' }))
    input.document.archivedBlocks.push({ block: block(5, { date: '2026-10-28' }), reason: 'deleted', archivedAt: '2026-11-01T10:00:00.000Z' },
      { block: block(6, { date: '2026-10-29' }), reason: 'deleted', archivedAt: '2026-10-29T07:00:00.000Z' })
    const before = JSON.stringify(input.document)
    const selected = weeklyReport(input)
    expect(selected.missingFeedbackCount).toBe(1)
    const pending = allMissingFeedback(input, selected)
    expect(pending.map(value => value.id)).toEqual([block(3).id, block(5).id, block(2).id])
    expect(pending.every(value => value.timeZone === 'Europe/Berlin')).toBe(true)
    expect(JSON.stringify(input.document)).toBe(before)
    const otherWeek = weeklyReport({ ...input, weekOf: '2026-10-26' })
    expect(otherWeek.missingFeedbackCount).toBe(2)
    expect(allMissingFeedback(input, otherWeek)).toEqual(pending)
  })
})
