import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it } from 'vitest'
import { resetLanguageForTests } from '../i18n/language'
import { emptyOrganizer, type OrganizerDocument, type OrganizerModule } from './organizer'
import { TU_DARMSTADT_CATALOG as catalog } from './studyCatalog'
import StudyPlanGraph, { semesterOverviewCredits, studyPlanColumns, StudyModuleTile } from './StudyPlanGraph'
import { SemesterPlan } from './StudyPage'

beforeEach(() => { resetLanguageForTests('de') })

function fixture(): OrganizerDocument {
  return { ...emptyOrganizer(), confirmedCatalogId: catalog.id,
    profile: { ...emptyOrganizer().profile, currentSemester: 7, graduationSemester: 9 },
    modules: catalog.modules.map((m, i) => ({ id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
      name: m.name, credits: m.credits, category: m.category, focusModuleId: null, originalSemester: m.semester,
      semester: i < 4 ? null : i === 4 ? 7 : i === 5 ? 9 : null,
      status: i < 4 ? 'passed' : i === 4 ? 'exam' : i === 5 ? 'failed' : 'open' })),
  }
}
describe('Getrennte Studienansichten', () => {
  it('zeigt sechs Ursprungssemester trotz Planung in 7–9 und verändert keine Daten', () => {
    const doc = fixture(), before = JSON.stringify(doc)
    const columns = studyPlanColumns(doc)
    expect(columns.map(c => c.key)).toEqual([1, 2, 3, 4, 5, 6].map(n => `semester-${n}`))
    expect(columns[0].modules).toHaveLength(6)
    expect(columns.flatMap(c => c.modules)).toHaveLength(32)
    const html = renderToStaticMarkup(createElement(StudyPlanGraph, { document: doc, onEdit: () => undefined, disabled: false }))
    expect(html).not.toContain('Außerhalb')
    expect(html).not.toContain('Fachsemester 7')
    expect(html).not.toContain('Fachsemester 9')
    expect(html).toContain('20 von 30 CP bestanden')
    expect(html).toContain('max="30" value="20"')
    expect(JSON.stringify(doc)).toBe(before)
  })
  it('zählt nur gespeicherte bestandene CP, unabhängig von Planung oder anderen Status', () => {
    const doc = fixture()
    expect(semesterOverviewCredits(studyPlanColumns(doc)[0].modules)).toEqual({ total: 30, passed: 20 })
    expect(studyPlanColumns(doc).reduce((sum, c) => sum + semesterOverviewCredits(c.modules).passed, 0)).toBe(20)
    const changed = doc.modules.map((m, i) => i === 4 ? { ...m, status: 'passed' as const, semester: null } : m)
    expect(semesterOverviewCredits(changed.filter(m => m.originalSemester === 1))).toEqual({ total: 30, passed: 26 })
    expect(semesterOverviewCredits([{ ...doc.modules[0], credits: 1.1 }, { ...doc.modules[4], credits: 2.2 }])).toEqual({ total: 3.3, passed: 1.1 })
  })
  it.each([['open', 'Offen', '○'], ['enrolled', 'Belegt', '◉'], ['exam', 'Prüfung geplant', '◷'], ['passed', 'Bestanden', '✓'], ['failed', 'Nicht bestanden', '!']] as const)('bewahrt %s als kompakte anklickbare Kachel mit Symbol', (status, label, symbol) => {
    const m = { ...fixture().modules[0], status, semester: null } as OrganizerModule
    const html = renderToStaticMarkup(createElement(StudyModuleTile, { module: m, onEdit: () => undefined, disabled: false }))
    expect(html).toContain('<button')
    expect(html).toContain(m.name)
    expect(html).toContain('2 CP')
    expect(html).toContain(`study-tile-${status}`)
    expect(html).toContain(label)
    expect(html).toContain(symbol)
    expect(html).not.toContain('Tatsächlich geplant')
    expect(html).not.toContain('Pflichtmodul')
  })
  it('zeigt in der persönlichen Planung nur den Profilzeitraum und erlaubt das Öffnen geplanter und ungeplanter Module', () => {
    const doc = fixture(), before = JSON.stringify(doc)
    const html = renderToStaticMarkup(createElement(SemesterPlan, { document: doc, onEdit: () => undefined }))
    for (const n of [7, 8, 9]) expect(html).toContain(`Fachsemester ${n}`)
    expect(html).not.toContain('Fachsemester 1')
    expect(html).not.toContain(doc.modules[0].name)
    expect(html).toContain(`${doc.modules[4].name}, 6 CP, Prüfung geplant, bearbeiten`)
    expect(html).toContain(`${doc.modules[6].name}, 4 CP, Offen, bearbeiten`)
    expect(JSON.stringify(doc)).toBe(before)
  })
})
