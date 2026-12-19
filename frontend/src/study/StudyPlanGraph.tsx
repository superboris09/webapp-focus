import type { CSSProperties } from 'react'
import { originalSemesterOf, STATUSES, type OrganizerDocument, type OrganizerModule } from './organizer'
import { STUDY_CATALOGS } from './studyCatalog'

export function studyPlanColumns(document: OrganizerDocument) {
  const position = originalSemesterOf
  const catalog = STUDY_CATALOGS.find(c => c.id === document.confirmedCatalogId)
  const semesters = [...new Set([...(catalog?.modules.map(m => m.semester) ?? []), ...document.modules.flatMap(m => position(m) === null ? [] : [position(m)!])])].sort((a, b) => a - b)
  return [
    ...semesters.map(semester => ({ key: `semester-${semester}`, title: `Fachsemester ${semester}`, modules: document.modules.filter(m => position(m) === semester),
      hint: '' })),
    { key: 'unassigned', title: 'Noch nicht zugeordnet', hint: 'Ursprüngliches Semester unbekannt', modules: document.modules.filter(m => position(m) === null && m.status !== 'passed') },
    { key: 'passed', title: 'Bestanden · Semester unbekannt', hint: 'Altdaten ohne ursprüngliches Semester können manuell ergänzt werden.', modules: document.modules.filter(m => position(m) === null && m.status === 'passed') },
  ].filter(column => column.key.startsWith('semester-') || column.modules.length > 0)
}
const symbols: Record<OrganizerModule['status'], string> = { open: '○', enrolled: '◉', exam: '◷', passed: '✓', failed: '!' }
export function semesterOverviewCredits(modules: readonly OrganizerModule[]) {
  const tenths = (items: readonly OrganizerModule[]) => items.reduce((sum, m) => sum + Math.round(m.credits * 10), 0)
  return { total: tenths(modules) / 10, passed: tenths(modules.filter(m => m.status === 'passed')) / 10 }
}
export function StudyModuleTile({ module: m, onEdit, disabled }: { module: OrganizerModule; onEdit: (module: OrganizerModule) => void; disabled: boolean }) {
  return <button type="button" disabled={disabled} className={`study-module-tile study-tile-${m.status}`} onClick={() => onEdit(m)} aria-label={`${m.name}, ${m.credits} CP, ${STATUSES[m.status]}, bearbeiten`}>
    <strong>{m.name}</strong><span className="study-tile-meta"><span>{m.credits.toLocaleString('de-DE')} CP</span>
      <span><span aria-hidden="true">{symbols[m.status]} </span>{STATUSES[m.status]}</span>
    </span>
  </button>
}
export default function StudyPlanGraph({ document, onEdit, disabled }: { document: OrganizerDocument; onEdit: (module: OrganizerModule) => void; disabled: boolean }) {
  const catalog = STUDY_CATALOGS.find(c => c.id === document.confirmedCatalogId)
  const fixedCredits = catalog?.modules.reduce((sum, module) => sum + module.credits, 0)
  const columns = studyPlanColumns(document)
  return <section className="study-section" aria-labelledby="study-graph-title" id="study-graph" lang="de">
    <h2 id="study-graph-title">Studienübersicht</h2>
    <p id="study-graph-help">Ursprüngliche Semester. Kachel wählen, um Details und Status zu bearbeiten.</p>
    <ul className="study-graph-legend" aria-label="Modulstatus">{Object.entries(STATUSES).map(([status, label]) => <li key={status}><span aria-hidden="true">{symbols[status as OrganizerModule['status']]}</span> {label}</li>)}</ul>
    {!columns.length && <p>Noch keine Module erfasst.</p>}
    <div className="study-plan-graph" style={{ '--study-column-count': Math.max(1, columns.length) } as CSSProperties} aria-describedby="study-graph-help">{columns.map(column => {
      const credits = semesterOverviewCredits(column.modules)
      const label = `${credits.passed.toLocaleString('de-DE')} von ${credits.total.toLocaleString('de-DE')} CP bestanden`
      return <section className="study-plan-column" key={column.key} aria-label={column.title}>
      <h3>{column.title}</h3>{column.hint && <p>{column.hint}</p>}
      <p className="study-semester-progress"><strong>{label}</strong></p>
      {credits.total > 0 && <progress className="study-semester-bar" max={credits.total} value={credits.passed} aria-label={`${column.title}: ${label}`} />}
      {!column.modules.length && <p>Keine Module</p>}
      <ul>{column.modules.map(m => <li key={m.id}><StudyModuleTile module={m} disabled={disabled} onEdit={onEdit} /></li>)}</ul>
    </section>})}</div>
    {!!document.requirementGroups?.length && <section className="study-requirements" aria-label="Übergreifende Anforderungsgruppen">
      <h3>Übergreifende Studienbereiche</h3><p>CP-Spannen sind Anforderungen, keine bestandenen Leistungen und keine automatisch angelegten Module.</p>
      {catalog && fixedCredits !== undefined && <p>Für diesen Katalog ergeben {fixedCredits} konkrete CP und zusammen {catalog.totalCredits - fixedCredits} CP aus beiden Bereichen das Ziel von {catalog.totalCredits} CP; die beiden Spannen sind nicht unabhängig ausschöpfbar.</p>}
      <ul>{document.requirementGroups.map(group => <li key={group.id}><strong>{group.name}</strong> · {group.minCredits}–{group.maxCredits} CP · konkrete Module noch auszuwählen</li>)}</ul>
    </section>}
  </section>
}
