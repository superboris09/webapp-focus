import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ModuleContext } from '../../modules/ModuleProvider'
import { LearningBlockContext } from '../learning-blocks/LearningBlockProvider'
import { WeekCalendar } from '../learning-blocks/WeekCalendar'
import LearningBlockForm from '../learning-blocks/LearningBlockForm'
import LearningBlockDetails from '../learning-blocks/LearningBlockDetails'
import { PlanningContext } from './WeeklyPlanningProvider'
import { WeeklyPlanPreviewProvider } from './WeeklyPlanPreviewProvider'
import { createPreview } from './preview'
import { previewFixture } from './previewFixtures'
import PlanPreviewPanel from './PlanPreviewPanel'
import ProposalBlockEditor from './ProposalBlockEditor'
import { ProposalDetails, TimetableWorkspace } from './TimetableWorkspace'
import { PLANNING_STORAGE_KEY } from './localStoragePlanningRepository'
import { resetLanguageForTests } from '../../i18n/language'

beforeEach(() => resetLanguageForTests('de'))
afterEach(() => resetLanguageForTests('en'))

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-11-11T12:00:00.000Z')) })
afterEach(() => { vi.useRealTimers() })

async function setup() {
  const fixture = await previewFixture(false, true)
  const { sources, week, instant } = fixture
  const preview = createPreview(sources, week, instant, 'plan/1')
  const render = (content: ReactNode) => renderToStaticMarkup(createElement(MemoryRouter, null,
    createElement(ModuleContext.Provider, { value: sources.modules },
      createElement(LearningBlockContext.Provider, { value: sources.blocks },
        createElement(PlanningContext.Provider, { value: sources.planning }, createElement(WeeklyPlanPreviewProvider, null, content))))))
  return { ...fixture, preview, render }
}

describe('Interaktive Wochenplan-Vorschau im bestehenden Timetable', () => {
  it('zeigt den Kalender vor den eingeklappten Planungsdetails und öffnet keine Planung durch bloßes Anzeigen', async () => {
    const { render, storage, data } = await setup()
    const before = new Map(data)
    const html = render(createElement(TimetableWorkspace))
    expect(html.indexOf('id="week-calendar-title"')).toBeLessThan(html.indexOf('id="calendar-planning"'))
    const toolbar = html.match(/class="module-actions calendar-toolbar"[\s\S]*?<\/div>/)?.[0] ?? ''
    expect(toolbar).toContain('aria-controls="calendar-planning"')
    expect(toolbar).toContain('Vorschlag ansehen')
    expect(html.match(/<details[^>]*id="calendar-planning"[^>]*>/)?.[0]).not.toContain('open=""')
    expect(storage.setItem).not.toHaveBeenCalled()
    expect(data).toEqual(before)
  })
  it('zeigt vor der Erstellung nur die Planerstellung und danach die Übernahme als direkte Hauptaktion', async () => {
    const { render, preview, week } = await setup()
    const actions = { week, stale: false, busy: false, reasons: [], error: '', otherWeekPreview: false, onGenerate() {}, onDiscard() {}, onReload() {}, onAccept() {} }
    const initial = render(createElement(PlanPreviewPanel, { ...actions, preview: null }))
    expect(initial).toContain('Wochenplan erstellen')
    expect(initial).not.toContain('Wochenplan übernehmen</button>')
    expect(initial).toContain('<details class="preview-options">')
    const ready = render(createElement(PlanPreviewPanel, { ...actions, preview }))
    const primary = ready.slice(0, ready.indexOf('<details class="preview-options">'))
    expect(primary).toContain('Wochenplan übernehmen</button>')
    expect(primary).not.toContain('Wochenplan neu erstellen</button>')
    expect(ready).toContain('<summary>Lernzeit je Modul und Planungsdetails</summary>')
  })
  it('stellt alle drei Eintragsarten in denselben Kalender-/Listen-Markupstrukturen textlich unterscheidbar dar', async () => {
    const { render, preview, week } = await setup()
    const html = render(createElement(WeekCalendar, { week, onWeekChange: () => undefined, commitments: preview.plan.commitments, proposals: preview.plan.blocks }))
    for (const text of ['week-saved', 'week-commitment', 'week-proposal', 'Gespeichert', 'Fester Termin', 'Vorschlag – nicht gespeichert',
      'Mathematik', 'Arbeit', 'Manueller Termin', 'Listenansicht', 'Vorherige Woche', 'Aktuelle Woche', 'Nächste Woche']) expect(html).toContain(text)
    expect(html).toContain('data-proposal-id=')
    expect(html).toContain('--block-top:432px')
  })
  it('verwendet die übergebene Woche und zeigt keine Einträge aus einer anderen Woche', async () => {
    const { render, preview } = await setup()
    const html = render(createElement(WeekCalendar, { week: '2026-11-16', onWeekChange: () => undefined, commitments: preview.plan.commitments, proposals: preview.plan.blocks }))
    expect(html).toContain('16.11.2026')
    expect(html).toContain('22.11.2026')
    expect(html).not.toContain('class="week-block week-proposal')
    expect(html).not.toContain('class="week-block week-saved')
  })
  it('kennzeichnet veraltete Vorschläge auch direkt in der Kalenderbeschriftung', async () => {
    const { render, preview, week } = await setup()
    const html = render(createElement(WeekCalendar, { week, onWeekChange: () => undefined, proposals: preview.plan.blocks, proposalStale: true }))
    expect(html).toContain('Vorschlag – veraltet')
    expect(html).toContain('week-proposal-stale')
  })
  it('zeigt Stundenbilanzen und Prioritäten und aktiviert die ausdrückliche Übernahme einer aktuellen Vorschau', async () => {
    const { render, preview, week } = await setup()
    const html = render(createElement(PlanPreviewPanel, { week, preview, stale: false, busy: false, reasons: [], error: '', otherWeekPreview: false,
      onGenerate: () => undefined, onDiscard: () => undefined, onReload: () => undefined, onAccept: () => undefined }))
    for (const text of ['1 Stunde bereits gespeichert', '1 Stunde zusätzlich vorgeschlagen', '0 Stunden offener Bedarf', 'Warum diese Prioritäten?', 'Gesamten Vorschlag verwerfen', 'Wochenplan neu erstellen', '/timetable/settings']) expect(html).toContain(text)
    expect(html).toContain('<button type="button">Wochenplan übernehmen</button>')
    expect(html).toContain('2A.2-v1')
  })
  it('zeigt Fehler und veraltete Daten und blockiert die Erstellung bei unvollständigen Daten', async () => {
    const { render, preview, week } = await setup()
    const html = render(createElement(PlanPreviewPanel, { week, preview, stale: true, busy: false, reasons: ['Module werden geladen.'], error: 'Lesefehler', otherWeekPreview: false,
      onGenerate: () => undefined, onDiscard: () => undefined, onReload: () => undefined }))
    expect(html).toContain('Vorschau veraltet')
    expect(html).toContain('Lesefehler')
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Wochenplan neu erstellen<\/button>/)
    expect(html).toContain('Die bisherige Vorschau und gespeicherte Termine bleiben erhalten')
  })
  it('verwendet dieselben Eingabefelder im Vorschlagseditor und im manuellen Formular', async () => {
    const { render, preview, sources } = await setup()
    const proposal = render(createElement(ProposalBlockEditor, { block: preview.plan.blocks[0], modules: sources.modules.getSnapshot().modules,
      disabled: false, onApply: () => undefined, onCancel: () => undefined }))
    const manual = render(createElement(LearningBlockForm, { date: '2026-11-09', onSaved: () => undefined, onCancel: () => undefined }))
    for (const label of ['Modul', 'Datum', 'Startzeit', 'Endzeit', 'Lernziel (optional, höchstens 300 Zeichen)']) { expect(proposal).toContain(label); expect(manual).toContain(label) }
    expect(proposal).toContain('id="proposal-moduleId"')
    expect(manual).toContain('id="block-moduleId"')
    expect(proposal).toContain('Änderung in Vorschau anwenden')
    expect(proposal).not.toContain('Lernblock speichern')
    expect(manual).toContain('Lernblock speichern')
  })
  it('zeigt Vorschlagsdetails und deaktiviert Bearbeitung veralteter Vorschläge', async () => {
    const { render, preview } = await setup()
    const html = render(createElement(ProposalDetails, { block: { ...preview.plan.blocks[0], goal: 'Aufgaben 1–3' }, name: 'Mathematik', disabled: true,
      onEdit: () => undefined, onRemove: () => undefined, onClose: () => undefined }))
    expect(html).toContain('Vorschlag: Mathematik')
    expect(html).toContain('Aufgaben 1–3')
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Vorschlag bearbeiten<\/button>/)
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Aus Vorschau entfernen<\/button>/)
    expect(html).toContain('Nicht gespeichert')
  })
  it('erhält bestehende manuelle Details, Bearbeitung und Löschen', async () => {
    const { render, sources } = await setup()
    const block = sources.blocks.getSnapshot().blocks[0]
    const html = render(createElement(LearningBlockDetails, { block, onEdit: () => undefined, onClose: () => undefined }))
    expect(html).toContain('Manueller Termin')
    expect(html).toContain('Bearbeiten')
    expect(html).toContain('Lernblock löschen')
  })
  it('bindet die reale Arbeitsoberfläche an die bereits vorhandenen gemeinsamen Store-Instanzen', async () => {
    const { render, sources, storage, writes } = await setup()
    const html = render(createElement(TimetableWorkspace))
    expect(html).toContain('Vorschlag ansehen') // The existing past block now prompts review before additional planning.
    expect(html).toContain('Dein Wochenkalender')
    expect(html).toContain('Lernblock hinzufüge')
    expect(sources.blocks.getSnapshot().blocks).toHaveLength(1)
    expect(storage.setItem).not.toHaveBeenCalled()
    for (const write of Object.values(writes)) expect(write).not.toHaveBeenCalled()
  })
  it('erhält gespeicherte Daten und zeigt einen lesbaren Fehler bei beschädigten Planungseinstellungen', async () => {
    const { render, sources, data, storage } = await setup()
    data.set(PLANNING_STORAGE_KEY, '{')
    await expect(sources.planning.reload()).rejects.toThrow()
    const html = render(createElement(TimetableWorkspace))
    expect(html).toContain('Planungsgrundlagen konnten nicht gelesen werden')
    expect(html.slice(0, html.indexOf('id="calendar-planning"'))).toContain('role="alert"')
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Wochenplan erstellen<\/button>/)
    expect(html).toContain('Manueller Termin')
    expect(storage.setItem).not.toHaveBeenCalled()
  })
})
