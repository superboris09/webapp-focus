import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { ModuleContext } from '../../modules/ModuleProvider'
import { LearningBlockContext } from '../learning-blocks/LearningBlockProvider'
import LearningBlockDetails from '../learning-blocks/LearningBlockDetails'
import { WeekCalendar } from '../learning-blocks/WeekCalendar'
import { createPreview } from './preview'
import { previewFixture } from './previewFixtures'
import PlanPreviewPanel from './PlanPreviewPanel'
import { resetLanguageForTests } from '../../i18n/language'

beforeEach(() => resetLanguageForTests('de'))
afterEach(() => resetLanguageForTests('en'))

async function setup() {
  const context = await previewFixture(false, true)
  const preview = createPreview(context.sources, context.week, context.instant, 'plan/ui')
  function render(content: ReactNode) {
    return renderToStaticMarkup(createElement(MemoryRouter, null,
      createElement(ModuleContext.Provider, { value: context.sources.modules },
        createElement(LearningBlockContext.Provider, { value: context.sources.blocks }, content))))
  }
  return { ...context, preview, render }
}

describe('Ausdrückliche sichere Übernahme in der Oberfläche', () => {
  it('bietet die Übernahme einer aktuellen Vorschau ausdrücklich an, ohne beim Anzeigen zu schreiben', async () => {
    const { render, preview, week, storage } = await setup()
    const html = render(createElement(PlanPreviewPanel, { week, preview, stale: false, busy: false, reasons: [], error: '', otherWeekPreview: false,
      onGenerate: () => undefined, onDiscard: () => undefined, onReload: () => undefined, onAccept: () => undefined }))
    expect(html).toContain('<button type="button">Wochenplan übernehmen</button>')
    expect(html).toContain('Erst mit „Wochenplan übernehmen“ werden sie gespeichert')
    expect(storage.setItem).not.toHaveBeenCalled()
  })
  it.each(['stale', 'busy', 'editing', 'missing-data', 'empty', 'no-blocks'] as const)('verhindert Bestätigung im Zustand %s', async state => {
    const { render, preview, week } = await setup()
    const html = render(createElement(PlanPreviewPanel, { week, preview: state === 'empty' ? null : state === 'no-blocks' ? { ...preview, plan: { ...preview.plan, blocks: [] } } : preview,
      stale: state === 'stale', busy: state === 'busy', accepting: state === 'busy', editing: state === 'editing',
      reasons: state === 'missing-data' ? ['Bitte alle Daten laden.'] : [], error: '', otherWeekPreview: false,
      onGenerate: () => undefined, onDiscard: () => undefined, onReload: () => undefined, onAccept: () => undefined }))
    if (state === 'empty') expect(html).not.toMatch(/<button[^>]*>Wochenplan übernehmen<\/button>/)
    else expect(html).toMatch(/<button[^>]*disabled=""[^>]*>(Wochenplan übernehmen|Wird übernommen …)<\/button>/)
    if (state === 'busy') expect(html).toContain('Wochenplan wird geprüft und vollständig gespeichert')
    if (state === 'editing') expect(html).toContain('Änderung am Vorschlagsblock anwenden oder abbrechen')
  })
  it('zeigt nach der Übernahme sofort gespeicherte Planungsblöcke neben unveränderten manuellen Blöcken', async () => {
    const { render, preview, sources, week, storage } = await setup()
    await sources.blocks.acceptPlan({ preview, externalEpoch: 0 })
    storage.setItem.mockClear()
    const html = render(createElement(WeekCalendar, { week, onWeekChange: () => undefined }))
    expect(html).toContain('Gespeichert – aus Wochenplan')
    expect(html).toContain('Gespeichert – manuell')
    expect(html).toContain('Manueller Termin')
    expect(html).not.toContain('class="week-block week-proposal')
    expect(storage.setItem).not.toHaveBeenCalled()
  })
  it('erhält Herkunft und Bedienung auch nach manueller Bearbeitung eines übernommenen Blocks', async () => {
    const { render, preview, sources } = await setup()
    const result = await sources.blocks.acceptPlan({ preview, externalEpoch: 0 })
    const planner = result.blocks.find(block => block.source === 'planner')!
    const edited = await sources.blocks.update(planner.id, { ...planner, goal: 'Jetzt manuell ergänzt' })
    const html = render(createElement(LearningBlockDetails, { block: edited, onEdit: () => undefined, onClose: () => undefined }))
    expect(html).toContain('Aus einem bestätigten Wochenplan übernommen')
    expect(html).toContain('Jetzt manuell ergänzt')
    expect(html).toContain('Bearbeiten')
    expect(html).toContain('Lernblock löschen')
    expect(html).not.toContain('erledigt')
  })
  it('zeigt Erfolg und eine abgeschlossene Vorschau ohne erneut aktivierbare Übernahme', async () => {
    const { render, week } = await setup()
    const html = render(createElement(PlanPreviewPanel, { week, preview: null, stale: false, busy: false, reasons: [], error: '', otherWeekPreview: false,
      success: 'Wochenplan übernommen: 1 Lernblock ist jetzt gespeichert.', onGenerate: () => undefined, onDiscard: () => undefined, onReload: () => undefined, onAccept: () => undefined }))
    expect(html).toContain('role="status">Wochenplan übernommen')
    expect(html).not.toMatch(/<button[^>]*>Wochenplan übernehmen<\/button>/)
    expect(html).not.toContain('Gesamten Vorschlag verwerfen')
  })
  it('erhält bei einem Übernahmefehler die Vorschau und bietet eine Neuerstellung an', async () => {
    const { render, preview, week, storage } = await setup()
    const html = render(createElement(PlanPreviewPanel, { week, preview, stale: true, busy: false, reasons: [], error: 'Der Wochenplan ist veraltet.', otherWeekPreview: false,
      onGenerate: () => undefined, onDiscard: () => undefined, onReload: () => undefined, onAccept: () => undefined }))
    expect(html).toContain('Die bisherige Vorschau und gespeicherte Termine bleiben erhalten')
    expect(html).toContain('<button type="button">Wochenplan neu erstellen</button>')
    expect(html).toContain('Mathematik')
    expect(storage.setItem).not.toHaveBeenCalled()
  })
})
