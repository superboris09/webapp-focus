import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import WeeklyReviewPanel from './WeeklyReviewPanel'
import { weeklyReport } from './report'
import { recommendCarryover } from './recommend'
import { reportInput, nextInput } from './testFixtures'
import { id } from '../planning/engine/fixtures'
import { resetLanguageForTests } from '../../i18n/language'

beforeEach(() => resetLanguageForTests('de'))
afterEach(() => resetLanguageForTests('en'))

function setup() {
  const report = weeklyReport(reportInput()), recommendation = recommendCarryover({ report: reportInput(), nextWeek: nextInput() })
  const props: Parameters<typeof WeeklyReviewPanel>[0] = { report, recommendation, preview: null, busy: false, ready: true, stale: false, error: '', success: '',
    onOpen: vi.fn(), onConfirm: vi.fn(), onDiscard: vi.fn(), onCapture: vi.fn(), onPrevious: vi.fn(), onNext: vi.fn(), onMissing: vi.fn() }
  const render = () => renderToStaticMarkup(createElement(WeeklyReviewPanel, props))
  const preview = () => { props.preview = { ...recommendation, operationId: id(955), sourceVersion: 'test', activityRevision: 1, planningRevision: 1 } }
  return { props, render, preview }
}
describe('Inline weekly review', () => {
  it('shows the key facts and a single entry action while module details stay collapsed', () => {
    const { props, render } = setup(), html = render()
    for (const text of ['Dein Wochenrückblick', '4 Stunden tatsächlich gelernt', '0 Zeitziele erreicht', '0 Rückmeldungen offen', 'Vorschlag für nächste Woche ansehen', 'TM3', '120 Minuten zum Zeitziel offen']) expect(html).toContain(text)
    expect(html).toContain('<details class="review-module">')
    expect(props.onConfirm).not.toHaveBeenCalled(); expect(props.onCapture).not.toHaveBeenCalled()
  })
  it('shows unknown references without percentage claims or historical capture actions', () => {
    const { props, render } = setup(), input = reportInput(); input.document.weeklyGoalSnapshots = []
    props.report = weeklyReport(input); props.recommendation = recommendCarryover({ report: input, nextWeek: nextInput() })
    const html = render()
    expect(html).toContain('Für diese Woche wurde kein Ziel festgehalten')
    expect(html).not.toContain('Referenzziel unbekannt')
    expect(html).not.toContain('% des dokumentierten Zeitziels')
    expect(html).not.toContain('Wochenziele ab jetzt festhalten')
    expect(html).not.toContain('Vorschlag für nächste Woche ansehen')
  })
  it('labels running weeks as provisional and offers one-click access to last week', () => {
    const { props, render } = setup(), input = reportInput(0)
    input.planningInstant = '2026-11-07T08:00:00.000Z'; input.document.sessions = []
    props.report = weeklyReport(input)
    const html = render()
    expect(html).toContain('Vorläufige Auswertung'); expect(html).toContain('Letzte Woche auswerten')
  })
  it('makes missing feedback reachable directly without calling it skipped or learned', () => {
    const { props, render } = setup(), input = reportInput(0); input.document.sessions = []
    props.report = weeklyReport(input)
    const html = render()
    expect(html).toContain('1 Rückmeldungen offen')
    expect(html).toContain('Fehlende Rückmeldungen nachtragen')
    expect(html).toContain('Rückmeldung erfassen')
    expect(html).toContain('geplante Zeit wird nicht als Leistung gezählt')
    expect(html).toContain('<details class="review-missing" open="">')
    expect(html.indexOf('class="review-missing"')).toBeLessThan(html.indexOf('class="review-module"'))
  })
  it('presents explicit limited additions and separates consent from calendar changes', () => {
    const { render, preview } = setup(); preview()
    const html = render()
    for (const text of ['120 Minuten bisher + 60 Minuten Zusatzzeit = 180 Minuten', 'Zusatzzeit für nächste Woche bestätigen', 'Persönliche Wochenziele bleiben unverändert', 'Kalendertermine entstehen erst', 'Verwerfen']) expect(html).toContain(text)
  })
  it('blocks stale recommendations and preserves errors with an update action', () => {
    const { props, render, preview } = setup(); preview(); props.stale = true; props.error = 'Speicherfehler'
    const html = render()
    expect(html).toContain('Vorschlag aktualisieren'); expect(html).toContain('Speicherfehler')
    expect(html).not.toContain('Zusatzzeit für nächste Woche bestätigen')
  })
  it('labels understanding as subjective and retains open academic goals independently of minutes', () => {
    const { props, render } = setup(), input = reportInput(360)
    input.document.sessions[0].feedback = { understanding: 3, moduleProgressPercent: null, note: 'Noch üben' }
    props.report = weeklyReport(input)
    const html = render()
    expect(html).toContain('Zeitziel erreicht')
    expect(html).toContain('Fachlich noch offen')
    expect(html).toContain('keine objektive Wissensmessung')
    expect(html).toContain('Teilweise verstanden')
  })
  it('offers explicit capture for an unknown current week without silently writing', () => {
    const { props, render } = setup(), input = reportInput(0)
    input.document.weeklyGoalSnapshots = []; input.document.sessions = []; input.planningInstant = '2026-11-07T08:00:00.000Z'
    props.report = weeklyReport(input)
    expect(render()).toContain('Wochenziele ab jetzt festhalten')
    expect(props.onCapture).not.toHaveBeenCalled()
  })
  it('shows a clear navigation action after consent', () => {
    const { props, render } = setup(); props.success = 'Zusatzzeit bestätigt.'
    expect(render()).toContain('Folgewoche im Kalender öffnen')
  })
})
