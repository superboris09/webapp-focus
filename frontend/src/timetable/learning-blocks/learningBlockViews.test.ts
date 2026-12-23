import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ModuleContext } from '../../modules/ModuleProvider'
import { LocalStorageModuleRepository } from '../../modules/localStorageModuleRepository'
import { ModuleService } from '../../modules/module.service'
import { ModuleStore } from '../../modules/module.store'
import { LearningBlockContext } from './LearningBlockProvider'
import { LocalStorageLearningBlockRepository } from './repository'
import { LearningBlockService } from './service'
import { LearningBlockStore } from './store'
import { WeekCalendar } from './WeekCalendar'
import LearningBlockForm from './LearningBlockForm'
import LearningBlockDetails from './LearningBlockDetails'
import type { LearningBlock } from './types'
import { resetLanguageForTests } from '../../i18n/language'

beforeEach(() => resetLanguageForTests('de'))
afterEach(() => resetLanguageForTests('en'))

let modules: ModuleStore
let blocks: LearningBlockStore
let block: LearningBlock

beforeEach(async () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2027, 2, 25, 12))
  const memory = new Map<string, string>()
  const storage = { getItem: (key: string) => memory.get(key) ?? null, setItem: (key: string, value: string) => { memory.set(key, value) } }
  modules = new ModuleStore(new ModuleService(new LocalStorageModuleRepository({ storage })))
  await modules.ensureLoaded()
  const module = await modules.create({ name: 'Technische Mechanik 3', examDate: null, creditPoints: 5, examAttempt: 1, difficulty: 'hard' })
  blocks = new LearningBlockStore(new LearningBlockService(new LocalStorageLearningBlockRepository({ storage }),
    id => modules.getSnapshot().modules.some(module => module.id === id)))
  await blocks.ensureLoaded()
  block = await blocks.create({ moduleId: module.id, date: '2027-03-25', startTime: '09:00', endTime: '11:00', goal: 'Hörsaalübung 5 bearbeiten' })
})
afterEach(() => vi.useRealTimers())

function render(content: ReactNode) {
  return renderToStaticMarkup(createElement(MemoryRouter, null,
    createElement(ModuleContext.Provider, { value: modules }, createElement(LearningBlockContext.Provider, { value: blocks }, content))))
}

describe('Wochenkalender und Lernblockansichten', () => {
  it('zeigt korrekte Singularformen und lässt vollständige Modulnamen zugänglich', () => {
    const name = modules.getSnapshot().modules[0].name
    const html = render(createElement(WeekCalendar, { commitments: [{ occurrenceId: 'work/1', commitmentId: 'work', occurrenceDate: '2027-03-25', date: '2027-03-25', title: 'Arbeit', startTime: '12:00', endTime: '13:00' }] }))
    expect(html.match(/<p class="week-overview">[\s\S]*?<\/p>/)?.[0]).toContain('1 Lernblock · 1 fester Termin')
    expect(html).toContain(`aria-label="Gespeichert – manuell: ${name},`)
    expect(render(createElement(LearningBlockDetails, { block, onEdit() {}, onClose() {} }))).toContain(`Lernblock: ${name}`)
  })
  it('markiert für die mobile Tagesliste genau einen Tag und bietet sieben erreichbare Tagesbuttons', () => {
    const html = render(createElement(WeekCalendar, { week: '2027-03-22', onWeekChange() {}, today: '2027-03-25' }))
    const picker = html.match(/<nav class="week-day-picker"[\s\S]*?<\/nav>/)?.[0] ?? ''
    expect(picker).toContain('aria-label="Tag auswählen"')
    expect(picker.match(/aria-pressed="true"/g)).toHaveLength(1)
    expect(picker.match(/<button /g)).toHaveLength(7)
    expect(html.match(/data-selected="true"/g)).toHaveLength(1)
    expect(html).toContain('week-status-feedback-open')
    expect(html).toContain('<details class="calendar-options">')
    expect(blocks.getSnapshot().blocks).toEqual([block])
  })
  it('zeigt die aktuelle Montag-bis-Sonntag-Woche, Navigation und zeitlich positionierte Blöcke', () => {
    const html = render(createElement(WeekCalendar))
    for (const text of ['22.03.2027', '28.03.2027', 'Montag', 'Sonntag', 'Vorherige Woche', 'Nächste Woche', 'Aktuelle Woche',
      'Technische Mechanik 3', '09:00–11:00', 'Hörsaalübung 5 bearbeiten', 'Lernblock hinzufügen', 'Listenansicht']) expect(html).toContain(text)
    expect(html).toContain('--block-top:432px')
    expect(html).toContain('--block-height:96px')
  })
  it('übernimmt bestehende Angaben und bleibt nach Modul-Löschung bearbeitbar', async () => {
    await modules.remove(block.moduleId)
    const html = render(createElement(LearningBlockForm, { block, date: block.date, onSaved: () => undefined, onCancel: () => undefined }))
    expect(html).toContain('Gelöschtes Modul')
    expect(html).toContain('value="2027-03-25"')
    expect(html).toContain('value="09:00"')
    expect(html).toContain('Hörsaalübung 5 bearbeiten')
    expect(html).toContain('Abbrechen')
  })
  it('zeigt verwaiste Blöcke weiterhin im Kalender und mit Entfernen und Bearbeiten in den Details', async () => {
    await modules.remove(block.moduleId)
    expect(render(createElement(WeekCalendar))).toContain('Gelöschtes Modul')
    const html = render(createElement(LearningBlockDetails, { block, onEdit: () => undefined, onClose: () => undefined }))
    for (const text of ['Gelöschtes Modul', 'Bearbeiten', 'Lernblock löschen', 'Schließen', 'Hörsaalübung 5 bearbeiten']) expect(html).toContain(text)
    expect(blocks.getSnapshot().blocks).toHaveLength(1)
  })
  it('bietet ohne Module einen verständlichen Einstieg zur Modulverwaltung', async () => {
    await modules.remove(block.moduleId)
    const html = render(createElement(LearningBlockForm, { date: '2027-03-25', onSaved: () => undefined, onCancel: () => undefined }))
    expect(html).toContain('Lege zuerst ein')
    expect(html).toContain('href="/timetable/modules/new"')
    expect(html).toContain('disabled=""')
  })
  it('zeigt einen Kalender-Ladefehler ohne beschädigte Daten als leeren Kalender auszugeben', async () => {
    blocks = new LearningBlockStore(new LearningBlockService(new LocalStorageLearningBlockRepository({ storage: {
      getItem: () => '{', setItem: () => { throw new Error('Keine Daten überschreiben') },
    } }), () => true))
    await expect(blocks.reload()).rejects.toThrow()
    const html = render(createElement(WeekCalendar))
    expect(html).toContain('role="alert"')
    expect(html).not.toContain('Für diese Woche sind noch keine Lernblöcke geplant')
    expect(html).toContain('Lernblöcke neu laden')
  })
})
