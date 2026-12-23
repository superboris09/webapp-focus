import { beforeEach, describe, expect, it } from 'vitest'
import { resetLanguageForTests } from '../i18n/language'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { changeModuleStatus, emptyOrganizer, parseOrganizer, semesterLoad, studyProgress, type OrganizerModule } from './organizer'
import { TU_DARMSTADT_CATALOG as catalog, catalogOcrKey, suggestStudyCatalog } from './studyCatalog'
import { blankImportRow, catalogImportRows, catalogPreviewFromOcr, initialImportRows, prepareCatalogImport, recognizeModuleRows, type OcrLine } from './imageImport'
import { OrganizerRepository } from './organizer.repository'
import StudyPlanGraph, { studyPlanColumns } from './StudyPlanGraph'
import { ImportRows } from './StudyImageImport'
import type { StudyModule } from '../modules/module.types'

beforeEach(() => { resetLanguageForTests('de') })

describe('Geprüfter Katalog TU Darmstadt PO 2021, Anhang I (04.02.2021)', () => {
  it('enthält genau 32 konkrete Pflichtmodule mit 158 CP, zwei variable Gruppen und 180 CP Abschlussziel', () => {
    expect(catalog.modules).toHaveLength(32)
    expect(new Set(catalog.modules.map(m => m.id)).size).toBe(32)
    expect(catalog.modules.reduce((sum, m) => sum + m.credits, 0)).toBe(158)
    expect([1, 2, 3, 4, 5, 6].map(s => catalog.modules.filter(m => m.semester === s).length)).toEqual([6, 6, 6, 5, 4, 5])
    expect([1, 2, 3, 4, 5, 6].map(s => catalog.modules.filter(m => m.semester === s).reduce((n, m) => n + m.credits, 0))).toEqual([30, 32, 30, 28, 16, 22])
    expect(catalog.totalCredits).toBe(180)
    expect(catalog.groups.map(g => [g.name, g.minCredits, g.maxCredits])).toEqual([['Wahlpflichtbereich', 16, 19], ['Studium Generale', 3, 6]])
    expect(catalog.modules.some(m => /Wahlpflichtbereich|Studium Generale/.test(m.name))).toBe(false)
    expect(catalog.modules.find(m => m.name === 'Mathematische Grundlagen des Maschinellen Lernens')).toMatchObject({ credits: 4, semester: 4 })
    expect(catalog.modules.filter(m => m.name.startsWith('Ingenieurwissenschaft und Gesellschaft')).map(m => [m.name, m.credits])).toEqual([
      ['Ingenieurwissenschaft und Gesellschaft – Vorlesung', 2], ['Ingenieurwissenschaft und Gesellschaft – Seminar', 2],
    ])
    expect(catalog.differences.join(' ')).toContain('Mathematische Methoden')
    expect(catalog.differences.join(' ')).toContain('EMB')
    expect(catalog.sources.every(s => new URL(s.url).hostname.endsWith('tu-darmstadt.de'))).toBe(true)
  })
  it('schlägt nur einen Kandidaten vor, ohne anhand von Titel, Profil oder Einzelwort die PO zu behaupten', () => {
    const text = `Bachelor Maschinenbau Sustainable Engineering\n${catalog.modules.map(m => m.name.replace(' und ', '\nund ')).join('\n')}`
    expect(catalog.modules.filter(m => !(` ${catalogOcrKey(text)} `).includes(` ${catalogOcrKey(m.name)} `)).map(m => m.name)).toEqual([])
    expect(suggestStudyCatalog(text)).toMatchObject({ matched: 32, catalog: { id: catalog.id } })
    expect(suggestStudyCatalog('Bachelor Maschinenbau Sustainable Engineering')).toBeNull()
    expect(suggestStudyCatalog('Maschinenelemente\nund Mechatronik I')).toBeNull()
    expect(suggestStudyCatalog('Werkstoffkunde III')).toBeNull()
    expect(() => prepareCatalogImport(emptyOrganizer(), catalogImportRows(catalog, emptyOrganizer(), []), [], () => crypto.randomUUID(), catalog.id, false)).toThrow('bestätigt')
  })
  it('speichert 32 Module und zwei Gruppen atomar, bleibt nach Neuladen vollständig und erzeugt beim Zweitimport keine Duplikate', () => {
    let raw: string | null = null
    let writes = 0
    const repository = new OrganizerRepository({ getItem: () => raw, setItem: (_, value) => { writes++; raw = value } })
    const source = repository.load(), rows = catalogImportRows(catalog, source, [])
    expect(raw).toBeNull()
    const prepared = prepareCatalogImport(source, rows, [], () => crypto.randomUUID(), catalog.id, true)
    expect(writes).toBe(0)
    const saved = repository.save(prepared.document, source)
    expect(writes).toBe(1)
    expect(saved.modules).toHaveLength(32)
    expect(saved.requirementGroups).toHaveLength(2)
    expect(saved.modules.every(m => m.status === 'open' && m.originalSemester !== null && m.semester === null)).toBe(true)
    expect(studyProgress(saved)).toMatchObject({ passed: 0, recorded: 158 })
    expect(saved.profile).toEqual(source.profile)
    const loaded = repository.load()
    const secondRows = catalogImportRows(catalog, loaded, [])
    expect(secondRows.every(row => row.action === 'skip')).toBe(true)
    const second = prepareCatalogImport(loaded, secondRows, [], () => crypto.randomUUID(), catalog.id, true)
    expect(second.added).toBe(0)
    expect(second.document.modules).toEqual(loaded.modules)
    expect(second.document.requirementGroups).toEqual(loaded.requirementGroups)
    expect(repository.load()).toEqual(saved)
  })
  it('erkennt Aliasnamen und Focus-Zuordnungen, ergänzt bestehende Module nur nach bewusster Auswahl', () => {
    const existing: OrganizerModule = { id: crypto.randomUUID(), name: 'EMB – Projektarbeit', credits: 2, status: 'passed', semester: null, category: 'project', focusModuleId: null }
    const source = { ...emptyOrganizer(), modules: [existing] }
    const focus = { id: crypto.randomUUID(), name: 'Mathematische Methoden des Maschinellen Lernens', creditPoints: 4 } as StudyModule
    const rows = catalogImportRows(catalog, source, [focus])
    expect(rows[0].action).toBe('skip')
    expect(rows.find(row => row.name.startsWith('Mathematische Grundlagen'))?.focusModuleId).toBe(focus.id)
    const associated = rows.map((row, i) => i ? row : { ...row, action: 'match' as const, targetId: existing.id, attachOriginal: true })
    const result = prepareCatalogImport(source, associated, [focus], () => crypto.randomUUID(), catalog.id, true)
    expect(result.document.modules[0]).toMatchObject({ ...existing, originalSemester: 1, catalogModuleId: catalog.modules[0].id })
    expect(result.document.modules).toHaveLength(32)
    expect(result.document.modules[0].name).toBe('EMB – Projektarbeit')
    const originalKnown = { ...source, modules: [{ ...existing, originalSemester: 3 }] }
    const kept = prepareCatalogImport(originalKnown, associated, [focus], () => crypto.randomUUID(), catalog.id, true)
    expect(kept.document.modules[0].originalSemester).toBe(3)
    const noEnrichment = prepareCatalogImport(source, associated.map(r => ({ ...r, attachOriginal: false })), [focus], () => crypto.randomUUID(), catalog.id, true)
    expect(noEnrichment.document.modules[0]).toEqual(existing)
  })
  it('weist manipulierte Katalogwerte und abweichende vorhandene Gruppen zurück', () => {
    const source = emptyOrganizer(), rows = catalogImportRows(catalog, source, [])
    expect(() => prepareCatalogImport(source, [{ ...rows[0], credits: '99' }], [], () => crypto.randomUUID(), catalog.id, true)).toThrow('verändert')
    expect(() => prepareCatalogImport({ ...source, requirementGroups: [{ ...catalog.groups[0], minCredits: 1 }] }, rows, [], () => crypto.randomUUID(), catalog.id, true)).toThrow('keine Überschreibung')
  })
  it('identifiziert fragmentierte OCR ohne CP/Semester und liefert ausschließlich 32 vollständige Katalogmodule', () => {
    // Regression derived from reported fragment shapes, NOT the user's unavailable original image.
    const text = ['TU DARMSTADT', 'Bachelor Maschinenbau Sustainable Engineering', 'PO 2021',
      'Chemie für den', 'MATHEMATIK FÜR DEN', 'Maschinenelemente', 'GRUNDLAGEN DER', 'RECHNERGESTÜTZTES',
      'TECHNISCHE', 'MASCHINENBAU', 'Werkstoffkunde 1', 'und Mechatronik 1', 'DIGITALISIERUNG',
      'KONSTRUIEREN', 'THERMODYNAMIK 1', 'MECHANIK 2', 'Werkstoffkunde 2', 'Elastostatik',
      'Sensorik und Statistik', 'WÄRME-', 'MASCHINENBAU 2', 'Werkstoffkunde 3', 'UND STOFFÜBERTRAGUNG', 'Messtechnik'].join('\n')
    const preview = catalogPreviewFromOcr(text, emptyOrganizer(), [])
    expect(preview).not.toBeNull()
    expect(preview!.rows).toHaveLength(32)
    expect(preview!.suggestion.matched).toBeLessThan(6)
    expect(preview!.rows.map(r => [r.name, Number(r.credits), Number(r.semester)])).toEqual(catalog.modules.map(m => [m.name, m.credits, m.semester]))
    expect(preview!.rows.every(r => r.catalogModuleId && !r.name.includes('\n'))).toBe(true)
    expect(() => prepareCatalogImport(emptyOrganizer(), preview!.rows, [], () => crypto.randomUUID(), catalog.id, false)).toThrow('bestätigt')
  })
  it('verwechselt wiederholte Teilnamen nicht mit mehreren Modulgruppen und lehnt widersprechende PO-Angaben ab', () => {
    expect(suggestStudyCatalog('TU Darmstadt PO 2021 ' + 'Werkstoffkunde 1 Werkstoffkunde 2 Werkstoffkunde 3 '.repeat(20))).toBeNull()
    const all = catalog.modules.map(m => m.name).join('\n')
    expect(suggestStudyCatalog('TU Darmstadt PO 2027\n' + all)).toBeNull()
    expect(suggestStudyCatalog('TU Darmstadt PO2027\n' + all)).toBeNull()
    expect(suggestStudyCatalog('TU Darmstadt PO 2021 und PO 2027\n' + all)).toBeNull()
    expect(catalogPreviewFromOcr('Chemie für den\nMaschinenelemente\nund Mechatronik 1', emptyOrganizer(), [])).toBeNull()
  })
  it('normalisiert OCR ausschließlich zur Identifikation, einschließlich Ziffern und Silbentrennung', () => {
    expect(catalogOcrKey('Werkstoffkunde 3')).toBe(catalogOcrKey('Werkstoffkunde III'))
    expect(catalogOcrKey('Maschinenelemente\nund Mechatronik 1')).toBe(catalogOcrKey('Maschinenelemente und Mechatronik I'))
    expect(catalogOcrKey('Ingenieur-\nwissenschaft')).toBe(catalogOcrKey('Ingenieurwissenschaft'))
    expect(catalogOcrKey('Wärme-\nund Stoffübertragung')).toBe(catalogOcrKey('Wärme- und Stoffübertragung'))
  })
})

describe('Räumlich gruppierte allgemeine OCR', () => {
  const line = (text: string, x: number, y: number): OcrLine => ({ text, confidence: 96, bbox: { x0: x, y0: y, x1: x + 180, y1: y + 20 } })
  it('verbindet mehrzeilige Namen, Trennstriche, Lehrform und CP zu Kacheln statt Wortfragmenten', () => {
    const input = [line('3. Semester', 50, 10), line('6. Semester', 450, 10),
      line('Maschinenelemente', 50, 100), line('und Mechatronik I', 50, 125), line('8 CP', 50, 150),
      line('Ingenieur-', 450, 100), line('wissenschaft', 450, 125), line('und Gesellschaft', 450, 150), line('Vorlesung', 450, 175), line('2 CP', 450, 200),
      line('Physik für den Maschinenbau 4 CP', 50, 260), line('Unleserliches Fragment', 450, 300)]
    const before = JSON.stringify(input)
    const rows = recognizeModuleRows(input)
    expect(rows.filter(r => r.action === 'add').map(r => [r.name, r.credits, r.semester])).toEqual([
      ['Maschinenelemente und Mechatronik I', '8', '3'], ['Physik für den Maschinenbau', '4', '3'], ['Ingenieurwissenschaft und Gesellschaft Vorlesung', '2', '6'],
    ])
    expect(rows.some(r => ['Maschinenelemente', 'und Mechatronik I', 'Ingenieur-', 'wissenschaft', 'Vorlesung'].includes(r.name))).toBe(false)
    expect(rows.find(r => r.name === 'Unleserliches Fragment')?.action).toBe('skip')
    expect(JSON.stringify(input)).toBe(before)
    const html = renderToStaticMarkup(createElement(ImportRows, { rows: initialImportRows(rows, emptyOrganizer()), document: emptyOrganizer(), focusModules: [], onUpdate: () => undefined, onRemove: () => undefined }))
    expect(html).toContain('study-import-summary')
    expect(html).toContain('Textblock prüfen / korrigieren')
    expect(html).not.toContain('<details open=')
  })
  it('macht aus CP-Spannen keine Module mit willkürlichen CP', () => {
    const rows = recognizeModuleRows([line('Wahlpflichtbereich 16–19 CP', 50, 100), line('Studium Generale 3–6 CP', 50, 200)])
    expect(rows).toHaveLength(2)
    expect(rows.every(row => row.action === 'skip' && row.credits === '')).toBe(true)
    expect(rows[0].warnings.join(' ')).toContain('CP-Spanne')
  })
})

describe('Ursprungssemester und Rückwärtskompatibilität', () => {
  it('erhält ursprüngliche Semester beim Bestehen und Verschieben, ohne bestandene CP oder Planminuten doppelt zu zählen', () => {
    const imported = prepareCatalogImport(emptyOrganizer(), catalogImportRows(catalog, emptyOrganizer(), []), [], () => crypto.randomUUID(), catalog.id, true).document
    const source = { ...imported, modules: imported.modules.map(m => m.originalSemester === 5 ? { ...m, semester: 5 } : m) }
    const first = source.modules[0]
    const shifted = { ...first, semester: 5 }
    const passed = changeModuleStatus(shifted, 'passed')
    expect(passed).toMatchObject({ originalSemester: 1, semester: null, status: 'passed' })
    const next = parseOrganizer({ ...source, modules: source.modules.map(m => m.id === first.id ? passed : m) })
    expect(studyPlanColumns(next).find(c => c.key === 'semester-1')?.modules).toContainEqual(passed)
    expect(studyPlanColumns(next).flatMap(c => c.modules).filter(m => m.id === first.id)).toHaveLength(1)
    expect(studyProgress(next).passed).toBe(2)
    expect(semesterLoad(next.modules, 5)).toBe(16)
    const html = renderToStaticMarkup(createElement(StudyPlanGraph, { document: next, onEdit: () => undefined, disabled: false }))
    expect(html).toContain('study-tile-passed')
    expect(html).toContain('Übergreifende Studienbereiche')
    expect(html).toContain('16–19 CP')
    expect(html).toContain('3–6 CP')
  })
  it('liest alte V1-Daten ohne Schreibmigration oder erfundene Semester', () => {
    const legacy: OrganizerModule = { id: crypto.randomUUID(), name: 'Altmodul', credits: 5, status: 'passed', semester: null, category: 'required', focusModuleId: null }
    const source = { ...emptyOrganizer(), version: 1 as const, modules: [legacy] }
    const parsed = parseOrganizer(source)
    expect(parsed).toEqual(source)
    expect(parsed.modules[0]).not.toHaveProperty('originalSemester')
    expect(studyPlanColumns(parsed).find(c => c.key === 'passed')?.modules).toEqual([legacy])
    expect(() => parseOrganizer({ ...source, modules: [{ ...legacy, originalSemester: 61 }] })).toThrow()
    const planned = { ...legacy, status: 'open' as const, semester: 2 }
    expect(changeModuleStatus(planned, 'passed')).toMatchObject({ originalSemester: 2, semester: null })
    const unknownOriginal = { ...planned, originalSemester: null }
    expect(changeModuleStatus(unknownOriginal, 'passed')).toMatchObject({ originalSemester: null, semester: null })
    expect(studyPlanColumns({ ...source, modules: [unknownOriginal] }).find(c => c.key === 'unassigned')?.modules).toEqual([unknownOriginal])
  })
  it('migriert V1 erst beim bestätigten Schreiben nach V2 und behält den ganzen Altbestand', () => {
    const source = { ...emptyOrganizer(), version: 1 as const }
    let raw = JSON.stringify(source)
    let writes = 0
    const repository = new OrganizerRepository({ getItem: () => raw, setItem: (_, value) => { raw = value; writes++ } })
    expect(repository.load()).toEqual(source)
    expect(writes).toBe(0)
    const candidate = prepareCatalogImport(source, catalogImportRows(catalog, source, []), [], () => crypto.randomUUID(), catalog.id, true)
    const saved = repository.save(candidate.document, source)
    expect(saved.version).toBe(2)
    expect(writes).toBe(1)
    expect(saved.profile).toEqual(source.profile)
    expect(repository.load()).toEqual(saved)
  })
})
