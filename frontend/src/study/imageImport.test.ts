import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { resetLanguageForTests } from '../i18n/language'
import type { StudyModule } from '../modules/module.types'
import { emptyOrganizer, studyProgress, type OrganizerModule } from './organizer'
import { OrganizerRepository, ORGANIZER_STORAGE_KEY } from './organizer.repository'
import { blankImportRow, initialImportRows, prepareImageImport, recognizeModuleRows, validateImageFile, type ImportRow, type OcrLine } from './imageImport'
import StudyPlanGraph, { studyPlanColumns } from './StudyPlanGraph'
import { ImportRows } from './StudyImageImport'
import { recognizeWithEngine, type OcrEngine } from './localOcr'
import { readFileSync } from 'node:fs'

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const row = (key: string, patch: Partial<ImportRow> = {}): ImportRow => ({ ...blankImportRow(key), name: `Modul ${key}`, credits: '5', category: 'required', ...patch })
const line = (text: string, x0 = 50, y0 = 100, confidence = 95): OcrLine => ({ text, confidence, bbox: { x0, x1: x0 + 100, y0, y1: y0 + 20 } })
const existing: OrganizerModule = { id: id(1), name: 'Mechanik', credits: 5, focusModuleId: id(2), category: 'required', status: 'passed', semester: null }

beforeEach(() => { resetLanguageForTests('de') })

describe('Konservative Erkennung', () => {
  it('erkennt CP und Kategorien nur aus expliziten Angaben; Kreuze sind kein Leistungsnachweis', () => {
    const rows = recognizeModuleRows([line('✓ Mechanik 5 CP'), line('Wahlpflichtmodul Robotik 6 ECTS', 50, 150), line('Unleserlich 7 CP', 50, 200, 20), line('Mathematik 8', 50, 250)])
    expect(rows).toHaveLength(4)
    expect(rows[0]).toMatchObject({ name: 'Mechanik', credits: '5', semester: '', category: '' })
    expect(rows[1]).toMatchObject({ credits: '6', category: 'elective' })
    expect(rows[2]).toMatchObject({ credits: '', semester: '', category: '' })
    expect(rows[3].credits).toBe('')
    expect(rows.every(r => !('status' in r))).toBe(true)
  })
  it('nutzt eindeutige Semesterüberschriften und Positionen statt Textreihenfolge', () => {
    const rows = recognizeModuleRows([line('1. Semester', 50, 10), line('2. Semester', 350, 10), line('Mechanik 5 CP', 350), line('Mathematik 6 CP', 50)])
    expect(rows.map(r => [r.name, r.semester])).toEqual([['Mathematik', '1'], ['Mechanik', '2']])
    const ambiguous = recognizeModuleRows([line('1. Semester', 50, 10), line('1. Semester', 350, 10), line('Mechanik 5 CP')])
    expect(ambiguous[0].semester).toBe('')
    expect(recognizeModuleRows([line('1. Semester', 50, 10), line('Mechanik 5 CP')])[0].semester).toBe('')
  })
  it('trennt gemeinsam erkannte Zeilen anhand der Wortkoordinaten in Semester', () => {
    const words = [line('Mechanik', 50), line('5 CP', 150), line('Mathematik', 450), line('6 CP', 550)]
    const rows = recognizeModuleRows([line('1. Semester', 100, 10), line('2. Semester', 500, 10), { ...line('Mechanik 5 CP Mathematik 6 CP'), words }])
    expect(rows.map(r => [r.name, r.credits, r.semester])).toEqual([['Mechanik', '5', '1'], ['Mathematik', '6', '2']])
  })
  it('lässt mehrdeutige CP leer und verwirft keine schlecht lesbaren Namen', () => {
    expect(recognizeModuleRows([line('Mechanik 5 CP 6 CP')])[0].credits).toBe('')
    expect(recognizeModuleRows([line('Thesis 0 CP')])[0].credits).toBe('')
    expect(recognizeModuleRows([line('Kryptischer Modulname', 0, 100, 1)])[0].name).toBe('Kryptischer Modulname')
    expect(recognizeModuleRows([])).toEqual([])
  })
  it('akzeptiert ausschließlich die Bildformate und begrenzt Dateigrößen', () => {
    for (const type of ['image/png', 'image/jpeg', 'image/webp']) expect(() => validateImageFile({ type, size: 2000 })).not.toThrow()
    for (const file of [{ type: 'image/svg+xml', size: 100 }, { type: 'image/png', size: 0 }, { type: 'image/jpeg', size: 16 * 1024 * 1024 }]) expect(() => validateImageFile(file)).toThrow()
  })
})

describe('Importvorschau, Duplikate und atomare Speicherung', () => {
  it('erstellt bearbeitbare Vorschläge ohne Schreibzugriff; Abbruch lässt Bestand unverändert', () => {
    const source = { ...emptyOrganizer(), modules: [existing] }
    const before = JSON.stringify(source)
    const draft = initialImportRows([row('a', { name: '  MECHANIK ' }), row('b')], source)
    expect(draft[0].action).toBe('skip')
    const html = renderToStaticMarkup(createElement(ImportRows, { rows: draft, document: source, focusModules: [], onUpdate: () => undefined, onRemove: () => undefined }))
    expect(html).toContain('Mögliches Duplikat')
    expect(html).toContain('Bestehendem Organizer-Eintrag bewusst zuordnen')
    expect(html).toContain('value="  MECHANIK "')
    expect(JSON.stringify(source)).toBe(before)
  })
  it('bestätigt alle neuen Module in einem Schreibvorgang und erhält Status, Kalender und Focus-Module', () => {
    const source = { ...emptyOrganizer(), modules: [existing] }
    const data = new Map([[ORGANIZER_STORAGE_KEY, JSON.stringify(source)], ['focus.demo.modules', 'original'], ['focus.demo.learningBlocks', 'calendar']])
    const writes = vi.fn((key: string, value: string) => { data.set(key, value) })
    const repository = new OrganizerRepository({ getItem: key => data.get(key) ?? null, setItem: writes })
    const rows = [row('a', { name: 'Mechanik', action: 'match', targetId: existing.id }), row('b', { semester: '2', credits: '6,5' }), row('c', { action: 'skip' })]
    const expected = repository.load()
    const result = prepareImageImport(expected, rows, [], () => id(3))
    expect(writes).not.toHaveBeenCalled()
    const saved = repository.save(result.document, expected)
    expect(writes).toHaveBeenCalledTimes(1)
    expect(result).toMatchObject({ added: 1, matched: 1, skipped: 1 })
    expect(saved.modules[0]).toEqual(existing)
    expect(saved.modules[1]).toMatchObject({ status: 'open', credits: 6.5, semester: 2 })
    expect(repository.load()).toEqual(saved)
    expect(data.get('focus.demo.modules')).toBe('original')
    expect(data.get('focus.demo.learningBlocks')).toBe('calendar')
    expect(initialImportRows([row('b')], saved)[0].action).toBe('skip')
  })
  it('blockiert Namens-/Zuordnungsduplikate, unvollständige und beschädigte Zeilen ohne Teilbestände', () => {
    const source = { ...emptyOrganizer(), modules: [existing] }
    for (const invalid of [row('a', { name: 'MECHANIK' }), row('a', { focusModuleId: id(2) }), row('a', { credits: '' }), row('a', { credits: 'five' }), row('a', { credits: '99' }), row('a', { category: '' }), row('a', { semester: '0' }), row('a', { semester: 'NaN' }), row('a', { action: 'match', targetId: '' })]) {
      const original = JSON.stringify(source)
      expect(() => prepareImageImport(source, [row('valid'), invalid], [], () => crypto.randomUUID())).toThrow()
      expect(JSON.stringify(source)).toBe(original)
    }
    expect(() => prepareImageImport(source, [row('a', { name: 'Doppelt' }), row('b', { name: 'doppelt' })], [], () => crypto.randomUUID())).toThrow('Duplikat')
  })
  it('erlaubt nur vorhandene explizite Focus-Zuordnungen und erkennt Reimport', () => {
    const source = emptyOrganizer()
    const focus = { id: id(8), name: 'Focus Analysis' } as StudyModule
    const rows = [row('analysis', { focusModuleId: focus.id })]
    expect(() => prepareImageImport(source, rows, [], () => id(9))).toThrow('nicht verfügbar')
    const result = prepareImageImport(source, rows, [focus], () => id(9))
    expect(result.document.modules[0].focusModuleId).toBe(focus.id)
    expect(initialImportRows(rows, result.document)[0].action).toBe('skip')
    expect(() => prepareImageImport(result.document, [row('renamed', { focusModuleId: focus.id })], [focus], () => id(10))).toThrow('Duplikat')
  })
  it('Speicherfehler und veraltete Vorschauen hinterlassen keine Teilbestände', () => {
    const source = emptyOrganizer(), current = { ...source, revision: 1, modules: [existing] }
    const setItem = vi.fn()
    const repository = new OrganizerRepository({ getItem: () => JSON.stringify(current), setItem })
    const candidate = prepareImageImport(source, [row('a')], [], () => id(3))
    expect(() => repository.save(candidate.document, source)).toThrow('zwischenzeitlich')
    expect(setItem).not.toHaveBeenCalled()
    const fail = new OrganizerRepository({ getItem: () => JSON.stringify(source), setItem: () => { throw new Error('quota') } })
    expect(() => fail.save(candidate.document, source)).toThrow('quota')
    expect(fail.load()).toEqual(source)
  })
})

describe('Dynamischer Studienverlaufsplan', () => {
  it('aktualisiert Status, Kachel und CP aus derselben Quelle; Bestandene erscheinen genau einmal', () => {
    const source = { ...emptyOrganizer(), modules: [{ ...existing, status: 'enrolled' as const, semester: 2 }] }
    const before = renderToStaticMarkup(createElement(StudyPlanGraph, { document: source, disabled: false, onEdit: () => undefined }))
    expect(before).toContain('study-tile-enrolled'); expect(before).toContain('Belegt, bearbeiten')
    const next = { ...source, modules: [{ ...existing }] }
    const after = renderToStaticMarkup(createElement(StudyPlanGraph, { document: next, disabled: false, onEdit: () => undefined }))
    expect(after).toContain('study-tile-passed'); expect(after).toContain('Bestanden, bearbeiten')
    expect(studyProgress(source).passed).toBe(0); expect(studyProgress(next).passed).toBe(5)
    expect(studyPlanColumns(next).flatMap(c => c.modules)).toEqual([existing])
  })
  it('zeigt ursprüngliche Semester ohne Warnung zum persönlichen Zeitraum und besitzt textuelle Statusdarstellung', () => {
    const source = { ...emptyOrganizer(), modules: [{ ...existing, status: 'failed' as const, semester: 9 }] }
    const html = renderToStaticMarkup(createElement(StudyPlanGraph, { document: source, disabled: false, onEdit: () => undefined }))
    expect(html).toContain('Fachsemester 9'); expect(html).not.toContain('Außerhalb deines Planungszeitraums')
    expect(html).toContain('Nicht bestanden, bearbeiten')
    const css = readFileSync(new URL('./study.css', import.meta.url), 'utf8')
    expect(css).toContain('@media (max-width: 48rem)')
    expect(css).toContain('grid-auto-flow: row')
    expect(css).toContain('background: var(--moss-wash)')
  })
})

describe('OCR-Lebenszyklus ohne externe Bilder', () => {
  function engine() {
    return { terminate: vi.fn().mockResolvedValue({}), setParameters: vi.fn().mockResolvedValue({}), recognize: vi.fn().mockResolvedValue({ data: { text: 'Mechanik', blocks: [] } }) } as unknown as OcrEngine
  }
  it('übergibt das lokale Blob, bereinigt nach Erfolg und meldet Fehler ehrlich', async () => {
    const worker = engine(), image = new Blob(['test'])
    await expect(recognizeWithEngine(image, { signal: new AbortController().signal, onProgress: () => undefined }, async () => worker)).resolves.toEqual({ text: 'Mechanik', lines: [] })
    expect(worker.recognize).toHaveBeenCalledWith(image, {}, { blocks: true, text: true })
    expect(worker.terminate).toHaveBeenCalledOnce()
    const broken = engine(); vi.mocked(broken.recognize).mockRejectedValue(new Error('OCR unavailable'))
    await expect(recognizeWithEngine(image, { signal: new AbortController().signal, onProgress: () => undefined }, async () => broken)).rejects.toThrow('OCR unavailable')
    expect(broken.terminate).toHaveBeenCalledOnce()
  })
  it('bricht während Initialisierung ab und verwirft verspätete Ergebnisse', async () => {
    const abort = new AbortController(), worker = engine()
    let resolve!: (engine: OcrEngine) => void
    const pending = recognizeWithEngine(new Blob(), { signal: abort.signal, onProgress: () => undefined }, () => new Promise(done => { resolve = done }))
    abort.abort()
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    resolve(worker); await new Promise(done => setTimeout(done, 0))
    expect(worker.terminate).toHaveBeenCalledOnce(); expect(worker.recognize).not.toHaveBeenCalled()
  })
})
