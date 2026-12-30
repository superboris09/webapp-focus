import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { ModuleContext } from '../../modules/ModuleProvider'
import { LocalStorageModuleRepository } from '../../modules/localStorageModuleRepository'
import { ModuleService } from '../../modules/module.service'
import { ModuleStore } from '../../modules/module.store'
import { PlanningContext, usePlanningSettings, WeeklyPlanningProvider } from './WeeklyPlanningProvider'
import { LocalStoragePlanningRepository, PLANNING_STORAGE_KEY } from './localStoragePlanningRepository'
import { PlanningService } from './service'
import { PlanningStore } from './store'
import { PlanningErrors } from './PlanningFields'
import PlanningSettingsPage from './PlanningSettingsPage'
import WeeklyProfileForm from './WeeklyProfileForm'
import CommitmentEditor from './CommitmentEditor'
import ModuleLearningDemandForm from './ModuleLearningDemandForm'
import { suggestedProfile } from './editor'
import { emptyPlanningSettings } from './types'
import { memoryStorage, moduleId, settings, timestamp } from './testFixtures'
import { resetLanguageForTests } from '../../i18n/language'

beforeEach(() => resetLanguageForTests('de'))
afterEach(() => resetLanguageForTests('en'))

async function setup() {
  const memory = memoryStorage()
  // Real module records for UI selection; separate adapter storage keeps the sentinel tests meaningful.
  const moduleData = new Map<string, string>()
  const modules = new ModuleStore(new ModuleService(new LocalStorageModuleRepository({
    storage: { getItem: key => moduleData.get(key) ?? null, setItem: (key, value) => { moduleData.set(key, value) } }, createId: () => moduleId,
  })))
  await modules.ensureLoaded()
  await modules.create({ name: 'Technische Mechanik', examDate: '2027-02-28', creditPoints: 5, examAttempt: 1, difficulty: 'hard' })
  const repository = new LocalStoragePlanningRepository({ storage: memory.storage, now: () => timestamp })
  const store = new PlanningStore(new PlanningService(repository, id => modules.getSnapshot().modules.some(module => module.id === id)))
  await store.ensureLoaded()
  const render = (content: ReactNode) => renderToStaticMarkup(createElement(MemoryRouter, null,
    createElement(ModuleContext.Provider, { value: modules }, createElement(PlanningContext.Provider, { value: store }, content))))
  return { memory, repository, modules, store, render }
}

describe('Planungseinstellungen im Focus-Design', () => {
  it('zeigt drei Bereiche, lokale Speicherung und editierbare Startwerte ohne Schreiben', async () => {
    const { render, memory } = await setup()
    const html = render(createElement(PlanningSettingsPage))
    for (const text of ['Persönliche Planungseinstellungen', 'Wann kann ich lernen?', 'Wann habe ich feste Termine?', 'Wie viel möchte ich lernen?', 'Abgemeldet bleiben sie in diesem Browser', 'Lernzeiten speichern',
      'Montag', 'Sonntag', 'Erlaubte Lernzeitfenster', 'Wann lernst du am liebsten?', 'Vormittag', 'Nachmittag', 'Abend', 'Flexibel', 'Blockdauer, Pausen und Zeitzone']) expect(html).toContain(text)
    expect(html).toContain('aria-pressed="true"')
    expect(html).toContain('value="09:00"')
    expect(html).toContain('value="50"')
    expect(memory.writes).toBe(0)
  })

  it('zeigt gespeicherte Profilwerte und individuelle Präferenzen unverändert an', async () => {
    const { store, render } = await setup()
    const input = settings()
    input.profile!.days[0].preferredWindows = [{ startTime: '09:15', endTime: '09:45' }]
    await store.save(input, 0)
    const html = render(createElement(PlanningSettingsPage))
    expect(html).toContain('value="Europe/Berlin"')
    expect(html).toContain('value="15"')
    expect(html).toContain('Individuell gespeicherte Zeiten')
    expect(html).toContain('value="09:15"')
    expect(html).toContain('value="09:45"')
  })

  it('stellt die zentrale Fehlermeldung direkt am Feld mit zugänglicher Zuordnung dar', async () => {
    const { render } = await setup()
    const input = settings()
    input.commitments[0].endTime = '07:00'
    const html = render(createElement(PlanningErrors.Provider, { value: { 'commitments.0.endTime': 'Die Endzeit liegt vor dem Beginn.' } },
      createElement(CommitmentEditor, { draft: input, change: () => undefined, modules: [] })))
    expect(html).toContain('id="planning-commitments.0.endTime"')
    expect(html).toContain('aria-describedby="planning-commitments.0.endTime-error"')
    expect(html).toContain('aria-invalid="true"')
    expect(html).toContain('Die Endzeit liegt vor dem Beginn.')
    expect(html).toContain('value="07:00"')
  })

  it('zeigt Verpflichtungskategorien, Module, Serienausnahmen und Abwesenheiten im bestehenden Modell', async () => {
    const { render, modules } = await setup()
    const html = render(createElement(CommitmentEditor, { draft: settings(), change: () => undefined, modules: modules.getSnapshot().modules }))
    for (const text of ['Vorlesung', 'Hörsaalübung', 'Gruppenübung', 'Arbeit', 'Hobby', 'Sonstiges', 'Wöchentlich', 'Einmalig',
      'Technische Mechanik', 'Gültigkeitszeitraum', 'Ursprüngliches Termindatum', 'Fällt aus', 'Urlaub', 'Tagesausnahme', 'Für Zeitraum ergänzen']) expect(html).toContain(text)
    expect(html).toContain('value="2026-11-11"')
    expect(html).toContain('value="2027-01-03"')
    expect(html).toContain('Abwesenheiten bleiben blockierend')
  })

  it('zeigt Einzeltermine, teilweise Abwesenheit und Ersatztermine mit ihren gespeicherten Werten', async () => {
    const { render } = await setup()
    const draft = settings()
    draft.commitments.push({ ...draft.commitments[0], id: '00000000-0000-4000-8000-000000000009', title: 'Arbeit', category: 'work', schedule: { kind: 'once', date: '2026-12-01' } })
    draft.absences[0].window = { startTime: '13:00', endTime: '16:00' }
    draft.commitmentExceptions[0] = { ...draft.commitmentExceptions[0], kind: 'replace', date: '2026-11-16', startTime: '15:00', endTime: '17:00' }
    const html = render(createElement(CommitmentEditor, { draft, change: () => undefined, modules: [] }))
    expect(html).toContain('value="2026-12-01"')
    expect(html).toContain('Neues Datum')
    expect(html).toContain('value="2026-11-16"')
    expect(html).toContain('value="13:00"')
    expect(html).toContain('Gelöschtes Modul (Zuordnung bleibt erhalten)')
  })

  it('zeigt optionale Lernziele aus Modulen und unterscheidet leere Felder von 0', async () => {
    const { render, modules } = await setup()
    const draft = settings()
    draft.moduleDemands[0].weeklyTargetMinutes = 0
    const html = render(createElement(ModuleLearningDemandForm, { draft, change: () => undefined, modules: modules.getSnapshot().modules }))
    expect(html).toContain('Technische Mechanik')
    expect(html).toContain('Gewünschte Lernstunden pro Woche (optional)')
    expect(html).toContain('value="0"')
    expect(html).toContain('id="planning-moduleDemands.0.remainingMinutes"')
    expect(html).toContain('value=""')
    expect(html).toContain('Unbekannt / keine Angabe')
    expect(html).not.toContain('required=')
  })

  it('bietet ohne Module einen Einstieg und bewahrt verwaiste Lernbedarfe', async () => {
    const { render } = await setup()
    const html = render(createElement(ModuleLearningDemandForm, { draft: settings(), change: () => undefined, modules: [] }))
    expect(html).toContain('href="/timetable/modules/new"')
    expect(html).toContain('Er bleibt unverändert erhalten')
    const empty = render(createElement(ModuleLearningDemandForm, { draft: emptyPlanningSettings(), change: () => undefined, modules: [] }))
    expect(empty).not.toContain('Lernbedarfseinträge gehören')
  })

  it('zeigt beim Laden und bei beschädigtem Speicher keinen beschreibbaren Leerzustand', async () => {
    const { render, memory } = await setup()
    const bad = new PlanningStore(new PlanningService(new LocalStoragePlanningRepository({ storage: memory.storage }), () => true))
    const content = createElement(PlanningContext.Provider, { value: bad }, createElement(PlanningSettingsPage))
    expect(render(content)).toContain('Planungseinstellungen werden geladen')
    memory.data.set(PLANNING_STORAGE_KEY, '{')
    await expect(bad.ensureLoaded()).rejects.toThrow()
    const html = render(content)
    expect(html).toContain('role="alert"')
    expect(html).toContain('erneut laden')
    expect(html).not.toContain('Lernzeiten speichern')
    expect(memory.writes).toBe(0)
  })

  it('erhält feldbezogene Fehlermeldungen auch für erweiterte Profilangaben', async () => {
    const { render } = await setup()
    const html = render(createElement(PlanningErrors.Provider, { value: { 'profile.timeZone': 'Unbekannte Zeitzone' } },
      createElement(WeeklyProfileForm, { draft: { ...emptyPlanningSettings(), profile: suggestedProfile('Invalid') }, change: () => undefined })))
    expect(html).toContain('Unbekannte Zeitzone')
    expect(html).toContain('aria-describedby="planning-profile.timeZone-error planning-profile.timeZone-hint"')
  })
})

describe('Gemeinsamer Provider und Modulreferenzen', () => {
  it('liefert mehreren Verbrauchern denselben gespeicherten Zustand', async () => {
    const { store, render } = await setup()
    function Probe() { const state = usePlanningSettings(); return createElement('span', null, `Revision ${state.document?.revision}`) }
    const tree = createElement('div', null, createElement(Probe), createElement(Probe))
    expect(render(tree).match(/Revision 0/g)).toHaveLength(2)
    await store.save(settings(), 0)
    expect(render(tree).match(/Revision 1/g)).toHaveLength(2)
  })

  it('verwendet das injizierte Repository und prüft Referenzen gegen die vorhandenen Module', async () => {
    const { repository, modules, memory } = await setup()
    let captured: PlanningStore | undefined
    function Capture() { captured = usePlanningSettings().store; return null }
    renderToStaticMarkup(createElement(ModuleContext.Provider, { value: modules },
      createElement(WeeklyPlanningProvider, { repository }, createElement(Capture))))
    await captured!.ensureLoaded()
    await captured!.save(settings(), 0)
    expect(memory.writes).toBe(1)
    const draft = settings()
    draft.moduleDemands.push({ ...draft.moduleDemands[0], moduleId: '00000000-0000-4000-8000-000000000099' })
    await expect(captured!.save(draft, 1)).rejects.toThrow('existiert nicht')
    expect(memory.writes).toBe(1)
  })
})
