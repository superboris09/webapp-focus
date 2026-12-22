import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import AdaptivePanel from './AdaptivePanel'
import { planAdaptiveWeek } from './engine'
import { fixture, block, module, id } from '../engine/fixtures'
import { session, now } from '../../sessions/fixtures'
import type { ReschedulePreview } from './types'
import { automatic } from './testFixtures'
import { resetLanguageForTests } from '../../../i18n/language'

beforeEach(() => resetLanguageForTests('de'))
afterEach(() => resetLanguageForTests('en'))

function setup() {
  const analysis = planAdaptiveWeek({ ...fixture(), planningInstant: now, sessions: [session('skipped')], existingBlocks: [block(1), automatic()] })
  const active: ReschedulePreview = { ...analysis, operationId: id(800), sourceVersion: 'test', activityRevision: 1, activityVersion: 'test', planningRevision: 1, createdAt: now, edited: false }
  const controller: Parameters<typeof AdaptivePanel>[0]['controller'] = {
    analysis, analysisError: '', active, relevant: true, stale: false, busy: false, ready: true, error: '', success: '', editing: null, setEditing: vi.fn(), open: vi.fn(), discard: vi.fn(),
    edit: vi.fn(), omit: vi.fn(), accept: vi.fn(), modules: [module()], proposals: [], labels: {},
  }
  const onOpen = vi.fn()
  const render = () => renderToStaticMarkup(createElement(MemoryRouter, null, createElement(AdaptivePanel, { controller, onOpen })))
  return { controller, onOpen, render }
}
describe('Simple adaptive timetable preview', () => {
  it('offers a single visible entry action for detected changes, without writing', () => {
    const { controller, onOpen, render } = setup(); controller.active = null
    const html = render()
    expect(html).toContain('Dein Lernplan könnte angepasst werden.')
    expect(html).toContain('Vorschlag ansehen')
    expect(html).not.toContain('Änderungen übernehmen')
    expect(onOpen).not.toHaveBeenCalled(); expect(controller.accept).not.toHaveBeenCalled()
  })
  it('explains additions, unchanged blocks, real minutes and open academic goals', () => {
    const { render } = setup(), html = render()
    for (const text of ['Deinen Lernplan anpassen', 'Neu:', 'bleiben unverändert', 'Tatsächlich', 'Weiter reserviert', 'Restaufwand', 'Fachlich offene Lernziele', 'Manuell erhalten', 'Änderungen übernehmen', 'Vorschlag verwerfen']) expect(html).toContain(text)
  })
  it('shows removed and moved entries with before and after times', () => {
    const { controller, render } = setup()
    controller.active!.changes = [{ kind: 'move', before: automatic(), after: { ...automatic(), proposalId: 'move', date: '2026-11-13' }, reason: 'Arbeit hinzugekommen' },
      { kind: 'remove', before: automatic(3), reason: 'Zeitlernziel erfüllt' }]
    const html = render()
    for (const text of ['Angepasst:', 'Entfällt:', 'Bisher:', 'Vorschlag:', 'Arbeit hinzugekommen', 'Zeitlernziel erfüllt']) expect(html).toContain(text)
  })
  it('blocks stale acceptance and offers one recalculation action', () => {
    const { controller, render } = setup(); controller.stale = true
    const html = render()
    expect(html).toContain('Diese Vorschau ist veraltet')
    expect(html).toContain('Neu berechnen')
    expect(html).not.toContain('Änderungen übernehmen')
  })
  it('shows shortfalls and alternatives without claiming to increase limits', () => {
    const { controller, render } = setup(); controller.active!.plan.unplannedMinutes = 90
    const html = render()
    for (const text of ['1,5 Stunden', 'Die Limits werden nicht erhöht', 'Wochenziel reduzieren', 'Planungseinstellungen']) expect(html).toContain(text)
  })
  it('keeps errors and a retryable preview visible after a storage failure', () => {
    const { controller, render } = setup(); controller.error = 'Speicher voll'
    const html = render()
    expect(html).toContain('role="alert"'); expect(html).toContain('Speicher voll')
    expect(html).toContain('Änderungen übernehmen'); expect(html).toContain('Vorschau bleiben erhalten')
  })
  it('does not prompt for changes when there is no relevant need', () => {
    const { controller, render } = setup(); controller.relevant = false; controller.active = null
    expect(render()).not.toContain('Vorschlag ansehen')
  })
  it('disables acceptance for an empty proposal and displays unresolved goals without inventing appointments', () => {
    const { controller, render } = setup(); controller.active!.changes = []
    const html = render()
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Änderungen übernehmen/)
    expect(html).toContain('Keine Kalenderänderung erforderlich')
  })
})
