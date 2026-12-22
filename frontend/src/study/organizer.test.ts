import { beforeEach, describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { resetLanguageForTests } from '../i18n/language'
import { acceptSemesterProposal, emptyOrganizer, normalizeProfile, parseOrganizer, proposeSemesters, semesterLoad, studyProgress, type OrganizerDocument, type OrganizerModule } from './organizer'
import { ORGANIZER_STORAGE_KEY, OrganizerRepository } from './organizer.repository'
import { SemesterPlan } from './StudyPage'
import { documentTitle } from '../shell/documentTitle'

beforeEach(() => { resetLanguageForTests('de') })

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const entry = (n: number, patch: Partial<OrganizerModule> = {}): OrganizerModule => ({ id: id(n), name: `Modul ${n}`, focusModuleId: null, credits: 5, category: 'required', status: 'open', semester: null, ...patch })
const document = (modules: OrganizerModule[] = []): OrganizerDocument => ({ ...emptyOrganizer(), modules })

describe('Studienfortschritt und Validierung', () => {
  it('zählt ausschließlich bestandene CP und verwendet das explizite Abschlussziel', () => {
    const doc = document([entry(1, { status: 'passed', credits: 5.1 }), entry(2, { status: 'failed', credits: 2.2 }), entry(3, { status: 'exam', credits: 3.3 })])
    expect(studyProgress(doc)).toEqual({ passed: 5.1, recorded: 10.6, open: 5.5, remaining: null, percent: null })
    doc.profile.totalCredits = 10
    expect(studyProgress(doc)).toMatchObject({ remaining: 4.9, percent: 51 })
    doc.profile.totalCredits = 5
    expect(studyProgress(doc)).toMatchObject({ remaining: 0, percent: 100 })
  })
  it('verhindert doppelte IDs, Focus-Zuordnungen und versehentlich doppelte Modulnamen', () => {
    for (const modules of [
      [entry(1), entry(1)],
      [entry(1, { focusModuleId: id(9) }), entry(2, { focusModuleId: id(9) })],
      [entry(1, { name: ' Technische   Mechanik ' }), entry(2, { name: 'technische mechanik' })],
      [entry(1, { name: 'Analysis', status: 'passed' }), entry(2, { name: 'Analysis' })],
    ]) expect(() => parseOrganizer(document(modules))).toThrow('bereits')
  })
  it('bewahrt alle Status und Kategorien ohne erfundene Katalogregeln', () => {
    const modules = [entry(1), entry(2, { category: 'elective', status: 'enrolled' }), entry(3, { category: 'general', status: 'exam' }), entry(4, { category: 'project', status: 'failed' }), entry(5, { category: 'thesis', status: 'passed' })]
    expect(parseOrganizer(document(modules)).modules).toEqual(modules)
  })
  it('weist ungültige Profilwerte und unbekannte Datenformate zurück', () => {
    const profile = emptyOrganizer().profile
    for (const patch of [{ currentSemester: 0 }, { currentSemester: 7, graduationSemester: 6 }, { graduationSemester: 61 }, { totalCredits: 0 }, { averageGrade: Number.NaN }, { regulationsConfirmed: 'yes' }]) {
      expect(() => normalizeProfile({ ...profile, ...patch })).toThrow()
    }
    for (const patch of [{ version: 3 }, { revision: -1 }, { modules: null }, { modules: [entry(1, { credits: 1.23 })] }, { modules: [entry(1, { status: 'passed', semester: 2 })] }]) expect(() => parseOrganizer({ ...emptyOrganizer(), ...patch })).toThrow()
    expect(normalizeProfile({ ...profile, averageGrade: 8.2 })).toMatchObject({ averageGrade: 8.2 })
  })
})

describe('Manuelle Semesterplanung und bestätigte Vorschläge', () => {
  it('verteilt ausschließlich ungeplante offene Module deterministisch und ohne Schreibeffekte', () => {
    const doc = document([entry(1, { status: 'passed' }), entry(2, { semester: 1, credits: 20 }), entry(3, { credits: 10 }), entry(4, { credits: 5 }), entry(5, { status: 'failed', credits: 5 })])
    doc.profile.graduationSemester = 2
    const before = JSON.stringify(doc)
    const proposal = proposeSemesters(doc)
    expect(JSON.stringify(doc)).toBe(before)
    expect(proposal.assignments).toEqual([{ id: id(3), semester: 2 }, { id: id(4), semester: 2 }, { id: id(5), semester: 2 }])
    const accepted = acceptSemesterProposal(doc, proposal)
    expect(semesterLoad(accepted.modules, 1)).toBe(20)
    expect(semesterLoad(accepted.modules, 2)).toBe(20)
    expect(accepted.modules[0].semester).toBeNull()
    expect(accepted.modules[1]).toEqual(doc.modules[1])
    expect(() => acceptSemesterProposal({ ...doc, revision: 1 }, proposal)).toThrow('veraltet')
    expect(() => acceptSemesterProposal(doc, { ...proposal, assignments: [] })).toThrow('Ungültiger')
  })
  it('erhält Zuordnungen außerhalb eines verkürzten Zeitraums und zeigt sie sichtbar an', () => {
    const doc = document([entry(1, { semester: 6, name: 'Projekt' }), entry(2, { status: 'passed', name: 'Abgeschlossen' })])
    doc.profile.graduationSemester = 3
    expect(parseOrganizer(doc).modules[0].semester).toBe(6)
    const html = renderToStaticMarkup(createElement(SemesterPlan, { document: doc }))
    expect(html).toContain('Außerhalb deines aktuellen Planungszeitraums')
    expect(html).toContain('Projekt (Semester 6)')
    expect(html).not.toContain('Abgeschlossen')
    expect(html).toContain('Fachsemester 3')
    expect(documentTitle('/study')).toBe('Studium · Focus')
  })
})

describe('Isolierte versionierte Persistenz', () => {
  function memory() {
    const data = new Map<string, string>([['focus.demo.modules', 'original modules'], ['focus.demo.learningBlocks', 'original activities'], ['focus.demo.planningSettings', 'original plans']])
    const writes: string[] = []
    const storage = { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { writes.push(key); data.set(key, value) } }
    return { data, writes, storage, repository: new OrganizerRepository(storage) }
  }
  it('lädt ohne Schreibzugriff und speichert ausschließlich im neuen Namespace', () => {
    const { repository, writes, data } = memory()
    const initial = repository.load()
    expect(initial).toEqual(emptyOrganizer()); expect(writes).toEqual([])
    const saved = repository.save(document([entry(1)]), initial)
    expect(saved.revision).toBe(1)
    expect(repository.load()).toEqual(saved)
    expect(writes).toEqual([ORGANIZER_STORAGE_KEY])
    expect(data.get('focus.demo.modules')).toBe('original modules')
    expect(data.get('focus.demo.learningBlocks')).toBe('original activities')
    expect(data.get('focus.demo.planningSettings')).toBe('original plans')
    expect(() => repository.save(document(), initial)).toThrow('zwischenzeitlich')
    expect(repository.load()).toEqual(saved)
  })
  it('überschreibt beschädigte und zukünftige Speicherformate niemals', () => {
    for (const raw of ['{broken', JSON.stringify({ ...emptyOrganizer(), version: 9 }), JSON.stringify({ ...emptyOrganizer(), profile: null })]) {
      const { repository, data, writes } = memory()
      data.set(ORGANIZER_STORAGE_KEY, raw)
      expect(() => repository.load()).toThrow()
      expect(() => repository.save(document(), emptyOrganizer())).toThrow()
      expect(data.get(ORGANIZER_STORAGE_KEY)).toBe(raw)
      expect(writes).toEqual([])
    }
  })
  it('erhält den gespeicherten Stand bei Validierungs- und Speicherfehlern', () => {
    const { repository, storage, data, writes } = memory()
    const initial = repository.load()
    expect(() => repository.save(document([entry(1), entry(1)]), initial)).toThrow()
    expect(writes).toEqual([])
    const failing = new OrganizerRepository({ ...storage, setItem: () => { throw new Error('QuotaExceededError') } })
    expect(() => failing.save(document([entry(1)]), initial)).toThrow('QuotaExceededError')
    expect(data.has(ORGANIZER_STORAGE_KEY)).toBe(false)
    expect(repository.load()).toEqual(initial)
  })
  it('erkennt Änderungen zwischen Quellprüfung und Speicherung', () => {
    let reads = 0, written = false
    const repository = new OrganizerRepository({ getItem: () => ++reads === 1 ? null : JSON.stringify({ ...emptyOrganizer(), revision: 1 }), setItem: () => { written = true } })
    expect(() => repository.save(document(), emptyOrganizer())).toThrow('Parallele')
    expect(written).toBe(false)
  })
  it('meldet gesperrten Speicher ohne Schreibzugriff', () => {
    let written = false
    const repository = new OrganizerRepository({ getItem: () => { throw new Error('SecurityError') }, setItem: () => { written = true } })
    expect(() => repository.load()).toThrow('SecurityError')
    expect(() => repository.save(document(), emptyOrganizer())).toThrow('SecurityError')
    expect(written).toBe(false)
  })
})
