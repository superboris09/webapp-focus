import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ModuleContext } from '../modules/ModuleProvider'
import { ModuleService } from '../modules/module.service'
import { ModuleStore } from '../modules/module.store'
import { LocalStorageModuleRepository } from '../modules/localStorageModuleRepository'
import { demoModuleNavigation, timetableModuleNavigation } from '../modules/moduleNavigation'
import ModulesPage from '../pages/demo/ModulesPage'
import ModuleDetailPage from '../pages/demo/ModuleDetailPage'
import ModuleEditorPage from '../pages/demo/ModuleEditorPage'
import ModuleForm from '../components/modules/ModuleForm'
import ModuleDataStatus from '../components/modules/ModuleDataStatus'
import SiteHeader from '../shell/SiteHeader'
import App from '../shell/App'
import { documentTitle } from '../shell/documentTitle'
import * as reducedMotion from '../public/usePrefersReducedMotion'
import UpcomingExams from './UpcomingExams'
import { resetLanguageForTests } from '../i18n/language'

beforeEach(() => resetLanguageForTests('de'))
afterEach(() => resetLanguageForTests('en'))

const id = '00000000-0000-4000-8000-000000000001'
let store: ModuleStore

afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers() })

beforeEach(async () => {
  const data = new Map<string, string>()
  store = new ModuleStore(new ModuleService(new LocalStorageModuleRepository({
    storage: { getItem: key => data.get(key) ?? null, setItem: (key, value) => { data.set(key, value) } },
    createId: () => id,
  })))
  await store.ensureLoaded()
})

function render(content: ReactNode, path = '/') {
  return renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: [path] },
    createElement(ModuleContext.Provider, { value: store }, content)))
}

async function createModule() {
  return store.create({ name: 'Mathematik', examDate: '2027-02-28', creditPoints: 5.5, examAttempt: 2, difficulty: 'hard' })
}

describe('Timetable und Demo verwenden dieselben Modulansichten', () => {
  for (const [name, navigation] of [['Demo', demoModuleNavigation], ['Timetable', timetableModuleNavigation]] as const) {
    it(`${name}: Leerzustand verlinkt auf das passende Formular`, () => {
      const html = render(createElement(ModulesPage, { navigation }))
      expect(html).toContain('Erstes Modul erstellen')
      expect(html).toContain(`href="${navigation.create}"`)
    })

    it(`${name}: Übersicht zeigt alle Attribute und passende Details und Bearbeitung`, async () => {
      await createModule()
      const html = render(createElement(ModulesPage, { navigation }))
      for (const text of ['Mathematik', '28.02.2027', '5,5', 'Prüfungsversuch 2', 'Schwer']) expect(html).toContain(text)
      expect(html).toContain(`href="${navigation.detail(id)}"`)
      expect(html).toContain(`href="${navigation.edit(id)}"`)
      expect(html).toContain('aria-label="Modul Mathematik löschen"')
    })

    it(`${name}: Detailseite zeigt das gespeicherte Modul`, async () => {
      await createModule()
      const html = render(createElement(Routes, null, createElement(Route, {
        path: '/modules/:moduleId', element: createElement(ModuleDetailPage, { navigation }),
      })), `/modules/${id}`)
      expect(html).toContain('Mathematik')
      expect(html).toContain(`href="${navigation.edit(id)}"`)
      expect(html).toContain(`href="${navigation.overview}"`)
      expect(html).toContain('aria-label="Modul Mathematik löschen"')
    })

    it(`${name}: Bearbeiten übernimmt die Werte und das richtige Abbrechen-Ziel`, async () => {
      await createModule()
      const html = render(createElement(Routes, null, createElement(Route, {
        path: '/modules/:moduleId/edit', element: createElement(ModuleEditorPage, { navigation }),
      })), `/modules/${id}/edit`)
      for (const value of ['Mathematik', '2027-02-28', '5.5']) expect(html).toContain(`value="${value}"`)
      expect(html).toContain('value="hard" selected=""')
      expect(html).toContain(`href="${navigation.overview}"`)
    })

    it(`${name}: unbekannte IDs zeigen einen Rückweg statt eines Formulars`, () => {
      for (const Component of [ModuleDetailPage, ModuleEditorPage]) {
        const html = render(createElement(Routes, null, createElement(Route, {
          path: '/modules/:moduleId', element: createElement(Component, { navigation }),
        })), '/modules/ungueltig')
        expect(html).toContain('Modul nicht gefunden')
        expect(html).toContain(`href="${navigation.overview}"`)
        expect(html).not.toContain('<form')
      }
    })
  }

  it('zeigt dieselbe Änderung beim Wechsel zwischen Demo und Timetable', async () => {
    await createModule()
    await store.update(id, { name: 'Physik', examDate: null, creditPoints: 6, examAttempt: 1, difficulty: 'easy' })
    for (const navigation of [demoModuleNavigation, timetableModuleNavigation]) {
      const html = render(createElement(ModulesPage, { navigation }))
      expect(html).toContain('Physik')
      expect(html).toContain('Noch kein Prüfungstermin')
      expect(html).not.toContain('Mathematik')
    }
  })

  it('behält das bisherige Abbrechen-Ziel ohne Formularoption bei', () => {
    expect(render(createElement(ModuleForm, { busy: false, onSave: async () => undefined }))).toContain('href="/demo/modules"')
  })

  it('zeigt einen Ladefehler ohne irreführenden Leerzustand', async () => {
    store = new ModuleStore(new ModuleService(new LocalStorageModuleRepository({ storage: {
      getItem: () => '{', setItem: () => { throw new Error('Darf nicht schreiben') },
    } })))
    await expect(store.reload()).rejects.toThrow()
    const html = render(createElement(ModuleDataStatus))
    expect(html).toContain('role="alert"')
    expect(html).toContain('Module neu laden')
    expect(html).not.toContain('Erstes Modul erstellen')
  })
})

describe('Einbindung in die Focus-Navigation', () => {
  it('zeigt heute fällige Prüfungen mit Datum und CP aus dem gemeinsamen Zustand', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2027, 1, 28, 12))
    await createModule()
    const html = render(createElement(UpcomingExams))
    for (const text of ['Kommende Prüfungen', 'Mathematik', '28.02.2027', '5,5 CP', 'Heute']) expect(html).toContain(text)
    expect(html).toContain(`href="/timetable/modules/${id}"`)
    expect(html).toMatch(/datetime="2027-02-28"/i)
  })

  it('aktualisiert die Prüfungsübersicht nach Bearbeitung und Löschung ohne zweiten Datenbestand', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2027, 1, 27, 23, 59))
    await createModule()
    expect(render(createElement(UpcomingExams))).toContain('In 1 Tag')
    await store.update(id, { name: 'Physik', examDate: '2027-03-01', creditPoints: 6, examAttempt: 1, difficulty: 'easy' })
    const updated = render(createElement(UpcomingExams))
    expect(updated).toContain('Physik')
    expect(updated).toContain('In 2 Tagen')
    expect(updated).not.toContain('Mathematik')
    await store.remove(id)
    expect(render(createElement(UpcomingExams))).toContain('Keine kommenden Prüfungen eingetragen')
  })

  it('zeigt vergangene und fehlende Termine nicht als kommende Prüfungen, erhält aber die Module', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2027, 2, 1))
    await createModule()
    expect(render(createElement(UpcomingExams))).not.toContain('Mathematik')
    expect(render(createElement(ModulesPage))).toContain('Mathematik')
    await store.update(id, { name: 'Ohne Termin', examDate: null, creditPoints: 5, examAttempt: 1, difficulty: 'medium' })
    expect(render(createElement(UpcomingExams))).toContain('Keine kommenden Prüfungen eingetragen')
    expect(render(createElement(ModulesPage))).toContain('Ohne Termin')
  })

  it('zeigt Timetable und die integrierten Notes im echten Dashboard als verfügbar', () => {
    vi.spyOn(reducedMotion, 'usePrefersReducedMotion').mockReturnValue(true)
    const html = render(createElement(App), '/dashboard')
    const timetable = html.match(/<button\b[^>]*id="feature-option-timetable"[^>]*>/)?.[0]
    const notes = html.match(/<button\b[^>]*id="feature-option-notes"[^>]*>/)?.[0]
    expect(timetable).toBeDefined()
    expect(timetable).not.toContain('aria-disabled="true"')
    expect(notes).toBeDefined()
    expect(notes).not.toContain('aria-disabled="true"')
    expect(html).toContain('Stundenplan öffnen')
    expect(html).toContain('Timer öffnen')
  })
  it('hält im Header nur den Dashboard-Link und markiert ihn auf dem Dashboard', () => {
    for (const path of ['/timetable', `/timetable/modules/${id}/edit`]) {
      const html = render(createElement(SiteHeader), path)
      expect(html).toContain('href="/dashboard"')
      expect(html).not.toContain('href="/timer"')
      expect(html).not.toContain('href="/timetable"')
      expect(html).not.toContain('href="/study"')
      expect(html).not.toContain('href="/flashcards"')
      expect(html).not.toContain('href="/notes"')
    }
    const dashboardLink = render(createElement(SiteHeader), '/dashboard').match(/<a\b[^>]*href="\/dashboard"[^>]*>/)?.[0]
    expect(dashboardLink).toContain('aria-current="page"')
  })

  it('bindet sämtliche Timetable-Routen in den echten App-Router ein', () => {
    for (const path of ['/timetable', '/timetable/calendar', '/timetable/progress', '/timetable/modules', '/timetable/settings', '/timetable/modules/new', `/timetable/modules/${id}`, `/timetable/modules/${id}/edit`]) {
      const html = render(createElement(App), path)
      expect(html).toContain('Dein Studium im Blick.')
       expect(html).toContain('Abgemeldet bleiben sie in diesem Browser')
      expect(html).toContain('href="/dashboard"')
      expect(html).toContain('href="/timetable/settings"')
      expect(html).toContain('<h1 class="focus-sr-only">Dein Studium im Blick.</h1>')
      expect(html).toContain('<details class="timetable-info">')
      expect(html.match(/>Module neu laden<\/button>/g)).toHaveLength(1)
    }
  })

  it('erhält den Demo-Einstieg im echten App-Router', () => {
    const html = render(createElement(App), '/demo/modules')
    expect(html).toContain('Demo-Modus ohne echte Anmeldung')
    expect(html).toContain('dieselben Module wie Timetable')
  })

  it('benennt Timetable-Unterseiten und erhält bestehende Seitentitel', () => {
    for (const path of ['/timetable', '/timetable/modules/new', `/timetable/modules/${id}/edit`]) {
      expect(documentTitle(path)).toBe('Stundenplan · Focus')
    }
    expect(documentTitle('/demo/modules')).toBe('Module · Focus Demo')
    expect(documentTitle('/dashboard')).toBe('Dashboard · Focus')
    expect(documentTitle('/timer')).toBe('Timer · Focus')
    expect(documentTitle('/timetable-falsch')).toBe('Seite nicht gefunden · Focus')
  })
})

describe('UX 1.0A Lernbereiche', () => {
  it('markiert genau einen der vier Bereiche aktiv und erhält native Tastaturlinks', () => {
    for (const path of ['/timetable', '/timetable/calendar', '/timetable/progress', '/timetable/modules', '/timetable/modules/new']) {
      const html = render(createElement(App), path)
      expect(html.indexOf('class="focus-skip-link"')).toBeLessThan(html.indexOf('<header '))
      expect(html).toContain('id="learning-content" tabindex="-1"')
      const nav = html.match(/<nav class="timetable-nav"[\s\S]*?<\/nav>/)?.[0] ?? ''
      for (const label of ['Heute', 'Kalender', 'Fortschritt', 'Module']) expect(nav).toContain(label)
      expect(nav.match(/aria-current="page"/g)).toHaveLength(1)
      for (const target of ['/timetable', '/timetable/calendar', '/timetable/progress', '/timetable/modules']) expect(nav).toContain(`href="${target}"`)
    }
  })
})
