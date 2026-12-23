import type { CSSProperties } from 'react'
import { t } from '../i18n/translate'
import { useI18n } from '../i18n'
import { originalSemesterOf, STATUSES, statusLabel, type OrganizerDocument, type OrganizerModule } from './organizer'
import { STUDY_CATALOGS } from './studyCatalog'

export function studyPlanColumns(document: OrganizerDocument) {
  const position = originalSemesterOf
  const catalog = STUDY_CATALOGS.find(c => c.id === document.confirmedCatalogId)
  const semesters = [...new Set([...(catalog?.modules.map(m => m.semester) ?? []), ...document.modules.flatMap(m => position(m) === null ? [] : [position(m)!])])].sort((a, b) => a - b)
  return [
    ...semesters.map(semester => ({ key: `semester-${semester}`, title: t('study.subjectSemester', { n: semester }), modules: document.modules.filter(m => position(m) === semester),
      hint: '' })),
    { key: 'unassigned', title: t('study.unassignedColumn'), hint: t('study.originalUnknown'), modules: document.modules.filter(m => position(m) === null && m.status !== 'passed') },
    { key: 'passed', title: t('study.passedUnknown'), hint: t('study.passedUnknownHint'), modules: document.modules.filter(m => position(m) === null && m.status === 'passed') },
  ].filter(column => column.key.startsWith('semester-') || column.modules.length > 0)
}
const symbols: Record<OrganizerModule['status'], string> = { open: '○', enrolled: '◉', exam: '◷', passed: '✓', failed: '!' }
export function semesterOverviewCredits(modules: readonly OrganizerModule[]) {
  const tenths = (items: readonly OrganizerModule[]) => items.reduce((sum, m) => sum + Math.round(m.credits * 10), 0)
  return { total: tenths(modules) / 10, passed: tenths(modules.filter(m => m.status === 'passed')) / 10 }
}
export function StudyModuleTile({ module: m, onEdit, disabled }: { module: OrganizerModule; onEdit: (module: OrganizerModule) => void; disabled: boolean }) {
  const { t, formatNumber } = useI18n()
  const credits = formatNumber(m.credits)
  return <button type="button" disabled={disabled} className={`study-module-tile study-tile-${m.status}`} onClick={() => onEdit(m)} aria-label={t('study.tileLabel', { name: m.name, credits, status: statusLabel(m.status) })}>
    <strong>{m.name}</strong><span className="study-tile-meta"><span>{t('study.creditsValue', { value: credits })}</span>
      <span><span aria-hidden="true">{symbols[m.status]} </span>{statusLabel(m.status)}</span>
    </span>
  </button>
}
export default function StudyPlanGraph({ document, onEdit, disabled }: { document: OrganizerDocument; onEdit: (module: OrganizerModule) => void; disabled: boolean }) {
  const { t, formatNumber } = useI18n()
  const catalog = STUDY_CATALOGS.find(c => c.id === document.confirmedCatalogId)
  const fixedCredits = catalog?.modules.reduce((sum, module) => sum + module.credits, 0)
  const columns = studyPlanColumns(document)
  return <section className="study-section" aria-labelledby="study-graph-title" id="study-graph">
    <h2 id="study-graph-title">{t('study.overview')}</h2>
    <p id="study-graph-help">{t('study.graphHelp')}</p>
    <ul className="study-graph-legend" aria-label={t('study.moduleStatus')}>{(Object.keys(STATUSES) as OrganizerModule['status'][]).map(status => <li key={status}><span aria-hidden="true">{symbols[status]}</span> {statusLabel(status)}</li>)}</ul>
    {!columns.length && <p>{t('study.noModulesRecorded')}</p>}
    <div className="study-plan-graph" style={{ '--study-column-count': Math.max(1, columns.length) } as CSSProperties} aria-describedby="study-graph-help">{columns.map(column => {
      const credits = semesterOverviewCredits(column.modules)
      const label = t('study.creditsPassedOf', { passed: formatNumber(credits.passed), total: formatNumber(credits.total) })
      return <section className="study-plan-column" key={column.key} aria-label={column.title}>
      <h3>{column.title}</h3>{column.hint && <p>{column.hint}</p>}
      <p className="study-semester-progress"><strong>{label}</strong></p>
      {credits.total > 0 && <progress className="study-semester-bar" max={credits.total} value={credits.passed} aria-label={`${column.title}: ${label}`} />}
      {!column.modules.length && <p>{t('study.noModules')}</p>}
      <ul>{column.modules.map(m => <li key={m.id}><StudyModuleTile module={m} disabled={disabled} onEdit={onEdit} /></li>)}</ul>
    </section>})}</div>
    {!!document.requirementGroups?.length && <section className="study-requirements" aria-label={t('study.requirementGroups')}>
      <h3>{t('study.requirementTitle')}</h3><p>{t('study.requirementHelp')}</p>
      {catalog && fixedCredits !== undefined && <p>{t('study.requirementCatalog', { fixed: formatNumber(fixedCredits), groups: formatNumber(catalog.totalCredits - fixedCredits), total: formatNumber(catalog.totalCredits) })}</p>}
      <ul>{document.requirementGroups.map(group => <li key={group.id}><strong>{group.name}</strong> · {t('study.requirementItem', { min: formatNumber(group.minCredits), max: formatNumber(group.maxCredits) })}</li>)}</ul>
    </section>}
  </section>
}
