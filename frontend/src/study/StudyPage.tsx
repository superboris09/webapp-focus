import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useI18n } from '../i18n'
import SiteFooter from '../shell/SiteFooter'
import SiteHeader from '../shell/SiteHeader'
import { useModules } from '../modules/useModules'
import type { StudyModule } from '../modules/module.types'
import { ORGANIZER_STORAGE_KEY } from './organizer.repository'
import { openOrganizerStore } from '../learning-sync/openStores'
import { LocalOrganizerStore, type OrganizerStore } from './accountOrganizerRepository'
import AccountImportBanner from '../learning-sync/AccountImportBanner'
import { SESSION_CHANGED_EVENT } from '../identity/guestSession'
import { acceptSemesterProposal, CATEGORIES, categoryLabel, changeModuleStatus, normalizeProfile, originalSemesterOf, parseOrganizer, proposeSemesters, semesterLoad,
  semesterNumbers, STATUSES, statusLabel, studyProgress, type OrganizerDocument, type OrganizerModule, type SemesterProposal, type StudyProfile } from './organizer'
import './study.css'
import StudyImageImport from './StudyImageImport'
import StudyPlanGraph, { StudyModuleTile } from './StudyPlanGraph'

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="study-field"><span>{label}</span>{children}</label>
}

/** Same boundary as planning settings: links and page unload, not browser-history SPA navigation. */
function useUnsavedWarning(dirty: boolean) {
  const { t } = useI18n()
  useEffect(() => {
    if (!dirty) return
    const unload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    const link = (event: MouseEvent) => {
      if (!(event.target instanceof Element) || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
      const anchor = event.target.closest('a[href]')
      if (!anchor || anchor.getAttribute('href')?.startsWith('#') || anchor.getAttribute('target') === '_blank') return
      if (!window.confirm(t('study.unsavedLeave'))) { event.preventDefault(); event.stopPropagation() }
    }
    window.addEventListener('beforeunload', unload)
    window.document.addEventListener('click', link, true)
    return () => { window.removeEventListener('beforeunload', unload); window.document.removeEventListener('click', link, true) }
  }, [dirty, t])
}

export default function StudyPage() {
  const { t, formatNumber } = useI18n()
  const cp = (value: number) => formatNumber(value, { maximumFractionDigits: 1 })
  const message = (error: unknown) => error instanceof Error ? error.message : t('study.saveFailed')
  const [repository, setRepository] = useState<OrganizerStore | null>(null)
  const [document, setDocument] = useState<OrganizerDocument | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState<{ key: string; params?: Record<string, string | number> } | null>(null)
  const [externalChange, setExternalChange] = useState(false)
  const [proposal, setProposal] = useState<SemesterProposal | null>(null)
  const [editing, setEditing] = useState<OrganizerModule | 'new' | null>(null)
  const [importOpen, setImportOpen] = useState(false)
  const [studyView, setStudyView] = useState<'overview' | 'planning'>('overview')
  const modules = useModules()
  const editorRef = useRef<HTMLElement>(null)
  const errorRef = useRef<HTMLParagraphElement>(null)
  const repositoryRef = useRef<OrganizerStore | null>(null)
  repositoryRef.current = repository
  function load(store: OrganizerStore | null = repository) {
    if (!store) return
    void store.load().then((loaded) => {
      setDocument(loaded); setError(''); setExternalChange(false); setProposal(null); setEditing(null); setImportOpen(false)
      setNotice({ key: 'study.loaded' })
    }).catch((cause: unknown) => { setError(t('study.loadFailed', { detail: message(cause) })) })
  }
  useEffect(() => {
    let active = true
    const bind = () => {
      void openOrganizerStore().then((store) => {
        if (!active) return
        setRepository(store)
        load(store)
      }).catch((cause: unknown) => { if (active) setError(t('study.loadFailed', { detail: message(cause) })) })
    }
    bind()
    const onStorage = (event: StorageEvent) => {
      if (!(repositoryRef.current instanceof LocalOrganizerStore)) return
      if (event.key === ORGANIZER_STORAGE_KEY || event.key === null) setExternalChange(true)
    }
    window.addEventListener('storage', onStorage)
    window.addEventListener(SESSION_CHANGED_EVENT, bind)
    return () => {
      active = false
      window.removeEventListener('storage', onStorage)
      window.removeEventListener(SESSION_CHANGED_EVENT, bind)
    }
    // Loading follows the signed-in store, not draft edits.
  }, [])
  useEffect(() => { if (error) errorRef.current?.focus() }, [error])
  useEffect(() => {
    if (editing) editorRef.current?.querySelector<HTMLInputElement | HTMLSelectElement>('input, select')?.focus()
  }, [editing])
  async function save(candidate: OrganizerDocument, expected: OrganizerDocument | null = document): Promise<boolean> {
    if (!document || !repository) return false
    try {
      const saved = await repository.save(candidate, expected ?? document)
      setDocument(saved); setError(''); setNotice({ key: 'study.saved' }); setProposal(null)
      return true
    } catch (cause) { setError(message(cause)); setNotice(null); return false }
  }
  function reload() {
    if (window.confirm(t('study.reloadConfirm'))) load()
  }
  function openEditor(next: OrganizerModule | 'new') {
    if (editing && !window.confirm(t('study.discardEditor'))) return
    setEditing(next)
  }
  const progress = document ? studyProgress(document) : null
  return <div className="study-shell">
    <a className="study-skip" href="#study-main">{t('study.skip')}</a>
    <SiteHeader />
    <main className="study-page" id="study-main">
      <header className="study-heading"><div><p className="study-eyebrow">{t('study.eyebrow')}</p><h1>{t('study.title')}</h1>
        <p>{t('study.lead')}</p></div>
        <nav aria-label={t('study.navLabel')}><a href="#study-modules">{t('study.navModules')}</a><a href="#study-workspace" onClick={() => setStudyView('overview')}>{t('study.overview')}</a><a href="#study-workspace" onClick={() => setStudyView('planning')}>{t('study.planning')}</a><Link to="/timetable/calendar">{t('study.calendar')}</Link></nav>
      </header>
      <AccountImportBanner onImported={() => load()} />
      <p className="study-local">{t('study.localStorage')}</p>
      {error && <p ref={errorRef} tabIndex={-1} className="study-error" role="alert">{error}</p>}
      <p role="status" className="study-notice">{notice ? t(notice.key, notice.params) : ''}</p>
      {externalChange && <p className="study-error" role="alert">{t('study.externalChange')}</p>}
      <button type="button" className="study-secondary" onClick={reload}>{t('study.reload')}</button>
      {!document && !error && <p>{t('study.loading')}</p>}
      {document && progress && <>
        <section className="study-metrics" aria-label={t('study.progressLabel')}>
          <div><strong>{t('study.creditsValue', { value: cp(progress.passed) })}</strong><span>{t('study.passed')}</span></div>
          <div><strong>{t('study.creditsValue', { value: cp(progress.open) })}</strong><span>{t('study.openInList')}</span></div>
          <div><strong>{progress.remaining === null ? t('study.unknown') : t('study.creditsValue', { value: cp(progress.remaining) })}</strong><span>{t('study.remainingToGoal')}</span></div>
          <div><strong>{progress.percent === null ? t('study.stillOpen') : t('study.percentValue', { percent: progress.percent })}</strong><span>{t('study.ofCreditGoal')}</span></div>
        </section>
        {document.profile.totalCredits !== null && <progress aria-label={t('study.progressBar')} max={document.profile.totalCredits} value={Math.min(progress.passed, document.profile.totalCredits)} />}
        {document.profile.totalCredits === null && <p>{t('study.enterTotalCredits')}</p>}
        {document.profile.totalCredits !== null && progress.recorded > document.profile.totalCredits && <p className="study-warning">{t('study.creditsExceedGoal')}</p>}
        <details className="study-profile" open={!document.profile.program || undefined}>
          <summary>{document.profile.program ? t('study.profileSummaryProgram', { program: document.profile.program }) : t('study.profileSummary')}</summary>
          <ProfileForm key={JSON.stringify(document.profile)} profile={document.profile} disabled={externalChange}
            onSave={profile => save({ ...document, profile })} />
        </details>
        <section id="study-modules" className="study-section">
          <div className="study-section-heading"><h2>{t('study.yourModules')}</h2><div className="study-actions"><button type="button" disabled={externalChange} onClick={() => openEditor('new')}>{t('study.addModule')}</button><button type="button" className="study-secondary" disabled={externalChange || importOpen} onClick={() => setImportOpen(true)}>{t('study.importPlan')}</button></div></div>
          {importOpen && <StudyImageImport document={document} focusModules={modules.error ? [] : modules.modules} disabled={externalChange}
            onClose={() => setImportOpen(false)} onConfirm={async (result, expected) => {
              if (!(await save(result.document, expected))) return false
              setImportOpen(false)
              setNotice({ key: 'study.importDone', params: { added: result.added, matched: result.matched, skipped: result.skipped } })
              return true
            }} />}
          <p>{t('study.modulesHelp')}</p>
          {modules.error && <p className="study-error" role="alert">{t('study.focusLoadFailed', { detail: modules.error.message })} <button type="button" onClick={() => { void modules.reload().catch(() => undefined) }}>{t('study.reloadFocus')}</button></p>}
          <p className="study-warning">{document.confirmedCatalogId
            ? t('study.catalogConfirmed')
            : t('study.noCatalog')}</p>
          {editing && <section ref={editorRef} className="study-card" aria-label={t('study.editModuleRegion')}>
            <ModuleForm key={typeof editing === 'string' ? editing : editing.id} entry={editing === 'new' ? null : editing}
              focusModules={modules.modules} focusReady={modules.hasLoaded && !modules.error && !modules.isLoading}
              document={document} disabled={externalChange} onCancel={() => setEditing(null)} onSave={entry => {
                const exists = document.modules.some(m => m.id === entry.id)
                void save({ ...document, modules: exists ? document.modules.map(m => m.id === entry.id ? entry : m) : [...document.modules, entry] }).then(saved => { if (saved) setEditing(null) })
              }} />
          </section>}
          <details className="study-module-management"><summary>{t('study.manageModules', { count: document.modules.length })}</summary>
          <ModuleList document={document} focusModules={modules.modules} disabled={externalChange} onEdit={openEditor} onRemove={entry => {
            if (window.confirm(t('study.removeConfirm', { name: entry.name }))) {
              void save({ ...document, modules: document.modules.filter(m => m.id !== entry.id) }).then(saved => {
                if (saved && editing !== 'new' && editing?.id === entry.id) setEditing(null)
              })
            }
          }} />
          </details>
        </section>
        <div id="study-workspace" className="study-workspace">
          <div className="study-view-switch" role="group" aria-label={t('study.viewSwitch')}>
            <button type="button" className={studyView === 'overview' ? '' : 'study-secondary'} aria-pressed={studyView === 'overview'} aria-controls="study-overview-panel" onClick={() => setStudyView('overview')}>{t('study.overview')}</button>
            <button type="button" className={studyView === 'planning' ? '' : 'study-secondary'} aria-pressed={studyView === 'planning'} aria-controls="study-semesters" onClick={() => setStudyView('planning')}>{t('study.planning')}</button>
          </div>
        <div id="study-overview-panel" hidden={studyView !== 'overview'}><StudyPlanGraph document={document} onEdit={openEditor} disabled={externalChange} /></div>
        <section id="study-semesters" className="study-section" hidden={studyView !== 'planning'}>
          <h2>{t('study.planning')}</h2>
          <p>{t('study.planningLead', { from: document.profile.currentSemester, to: document.profile.graduationSemester })}</p>
          <p className="study-warning">{t('study.planningWarning')}</p>
          <SemesterPlan document={document} onEdit={openEditor} disabled={externalChange} />
          <div className="study-actions"><button type="button" disabled={externalChange || !document.modules.some(m => m.status !== 'passed' && m.semester === null)} onClick={() => { setProposal(proposeSemesters(document)); setNotice({ key: 'study.proposalCreated' }) }}>{t('study.distribute')}</button></div>
          <p>{t('study.proposalHelp')}</p>
          {proposal && <section className="study-card" aria-label={t('study.proposalRegion')}>
            <h3>{t('study.reviewProposal')}</h3><ul>{proposal.assignments.map(a => <li key={a.id}>{t('study.proposalItem', { name: document.modules.find(m => m.id === a.id)?.name ?? '', semester: a.semester })}</li>)}</ul>
            <p>{t('study.loadAfterProposal', { loads: semesterNumbers(document.profile).map(n => t('study.semesterLoadItem', { n, credits: cp(semesterLoad(document.modules, n) + proposal.assignments.filter(a => a.semester === n).reduce((s, a) => s + document.modules.find(m => m.id === a.id)!.credits, 0)) })).join(' · ') })}</p>
            <div className="study-actions"><button type="button" disabled={externalChange} onClick={() => {
              try { void save(acceptSemesterProposal(document, proposal)) } catch (cause) { setError(message(cause)) }
            }}>{t('study.confirmProposal')}</button><button type="button" className="study-secondary" onClick={() => { setProposal(null); setNotice({ key: 'study.proposalDiscarded' }) }}>{t('study.discardProposal')}</button></div>
          </section>}
        </section>
        </div>
        <section className="study-section"><h2>{t('study.timetableTitle')}</h2>
          <p>{t('study.timetableHelp')}</p>
          <div className="study-actions"><Link to="/timetable/calendar">{t('study.openCalendar')}</Link><Link to="/timetable/settings">{t('study.manageLectures')}</Link><Link to="/timetable/modules">{t('study.manageFocusModules')}</Link></div>
          <p>{t('study.timetableNote')}</p>
        </section>
      </>}
    </main>
    <SiteFooter compact />
  </div>
}

function ProfileForm({ profile, disabled, onSave }: { profile: StudyProfile; disabled: boolean; onSave: (profile: StudyProfile) => boolean | Promise<boolean> }) {
  const { t } = useI18n()
  const message = (error: unknown) => error instanceof Error ? error.message : t('study.saveFailed')
  const [draft, setDraft] = useState(profile)
  const [error, setError] = useState('')
  useUnsavedWarning(JSON.stringify(draft) !== JSON.stringify(profile))
  function submit(event: FormEvent) {
    event.preventDefault()
    void (async () => {
      try {
        if (!(await onSave(normalizeProfile(draft)))) return
        setError('')
      } catch (cause) { setError(message(cause)) }
    })()
  }
  return <form onSubmit={submit}>
    <fieldset disabled={disabled}><legend>{t('study.profileLegend')}</legend>
      <button type="button" className="study-secondary" onClick={() => setDraft({ ...draft, university: 'TU Darmstadt', program: 'Bachelor Maschinenbau – Sustainable Engineering', regulations: 'PO 2021', regulationsConfirmed: false })}>{t('study.useExample')}</button>
      <p>{t('study.exampleHelp')}</p>
      <div className="study-grid">
        <Field label={t('study.university')}><input value={draft.university} maxLength={160} onChange={e => setDraft({ ...draft, university: e.target.value })} /></Field>
        <Field label={t('study.program')}><input value={draft.program} maxLength={160} onChange={e => setDraft({ ...draft, program: e.target.value })} /></Field>
        <Field label={t('study.regulations')}><input value={draft.regulations} maxLength={160} placeholder={t('study.regulationsPlaceholder')} onChange={e => setDraft({ ...draft, regulations: e.target.value, regulationsConfirmed: false })} /></Field>
        <label className="study-check"><input type="checkbox" checked={draft.regulationsConfirmed} onChange={e => setDraft({ ...draft, regulationsConfirmed: e.target.checked })} />{t('study.regulationsChecked')}</label>
        <Field label={t('study.currentSemester')}><input required type="number" min="1" max="60" step="1" value={draft.currentSemester} onChange={e => setDraft({ ...draft, currentSemester: e.target.valueAsNumber })} /></Field>
        <Field label={t('study.graduationSemester')}><input required type="number" min={draft.currentSemester} max="60" step="1" value={draft.graduationSemester} onChange={e => setDraft({ ...draft, graduationSemester: e.target.valueAsNumber })} /></Field>
        <Field label={t('study.totalCredits')}><input type="number" min="0.1" max="1000" step="0.1" value={draft.totalCredits ?? ''} onChange={e => setDraft({ ...draft, totalCredits: e.target.value === '' ? null : e.target.valueAsNumber })} /></Field>
        <Field label={t('study.averageGrade')}><input type="number" min="0.01" max="100" step="any" value={draft.averageGrade ?? ''} onChange={e => setDraft({ ...draft, averageGrade: e.target.value === '' ? null : e.target.valueAsNumber })} /></Field>
      </div>
      <p>{draft.regulationsConfirmed ? t('study.regulationsConfirmedNote') : t('study.regulationsPending')} {t('study.gradeNote')}</p>
      {error && <p role="alert" className="study-error">{error}</p>}
      <button type="submit">{t('study.saveProfile')}</button>
    </fieldset>
  </form>
}

function ModuleForm({ entry, focusModules, focusReady, document, disabled, onSave, onCancel }: {
  entry: OrganizerModule | null; focusModules: readonly StudyModule[]; focusReady: boolean; document: OrganizerDocument; disabled: boolean
  onSave: (entry: OrganizerModule) => void; onCancel: () => void
}) {
  const { t, formatNumber } = useI18n()
  const cp = (value: number) => formatNumber(value, { maximumFractionDigits: 1 })
  const message = (error: unknown) => error instanceof Error ? error.message : t('study.saveFailed')
  const [draft, setDraft] = useState<Omit<OrganizerModule, 'id'>>(entry ? { ...entry, originalSemester: originalSemesterOf(entry) } : { focusModuleId: null, name: '', credits: Number.NaN, category: 'required', status: 'open', semester: null, originalSemester: null })
  const [initialDraft] = useState(() => JSON.stringify(draft))
  const dirty = JSON.stringify(draft) !== initialDraft
  useUnsavedWarning(dirty)
  const [error, setError] = useState('')
  const available = focusModules.filter(m => !document.modules.some(other => other.focusModuleId === m.id && other.id !== entry?.id))
  const numbers = semesterNumbers(document.profile)
  function submit(event: FormEvent) {
    event.preventDefault()
    try {
      const next = { ...draft, id: entry?.id ?? crypto.randomUUID() }
      parseOrganizer({ ...document, modules: [...document.modules.filter(m => m.id !== next.id), next] })
      onSave(next)
    } catch (cause) { setError(message(cause)) }
  }
  return <form onSubmit={submit}><h3>{entry ? t('study.editModule') : t('study.addModule')}</h3>
    <p>{t('study.plannedNow', { value: draft.semester === null ? t('study.stillOpenPlan') : t('study.subjectSemester', { n: draft.semester }) })} {t('study.originallyRecommended', { value: draft.originalSemester === null || draft.originalSemester === undefined ? t('study.unknownSemester') : t('study.subjectSemester', { n: draft.originalSemester }) })}</p>
    <fieldset disabled={disabled}><legend>{t('study.moduleLegend')}</legend>
      <Field label={t('study.matchFocus')}><select value={draft.focusModuleId ?? ''} onChange={e => {
        const selected = focusModules.find(m => m.id === e.target.value)
        setDraft({ ...draft, focusModuleId: selected?.id ?? null, ...(selected ? { name: selected.name, credits: selected.creditPoints } : {}) })
      }}>
        <option value="">{t('study.ownEntry')}</option>
        {draft.focusModuleId && !available.some(m => m.id === draft.focusModuleId) && <option value={draft.focusModuleId}>{t('study.previousMatch')}</option>}
        {available.map(m => <option key={m.id} value={m.id} disabled={!focusReady}>{t('study.focusOption', { name: m.name, credits: cp(m.creditPoints) })}</option>)}
      </select></Field>
      {!focusReady && <p>{t('study.focusUnavailable')}</p>}
      <div className="study-grid">
        <Field label={t('study.moduleName')}><input required maxLength={160} value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} /></Field>
        <Field label={t('study.credits')}><input required type="number" min="0.1" max="60" step="0.1" value={Number.isFinite(draft.credits) ? draft.credits : ''} onChange={e => setDraft({ ...draft, credits: e.target.valueAsNumber })} /></Field>
        <Field label={t('study.category')}><select value={draft.category} onChange={e => setDraft({ ...draft, category: e.target.value as OrganizerModule['category'] })}>{(Object.keys(CATEGORIES) as OrganizerModule['category'][]).map(key => <option key={key} value={key}>{categoryLabel(key)}</option>)}</select></Field>
        <Field label={t('study.status')}><select value={draft.status} onChange={e => setDraft(changeModuleStatus({ ...draft, id: entry?.id ?? 'draft' }, e.target.value as OrganizerModule['status']))}>{(Object.keys(STATUSES) as OrganizerModule['status'][]).map(key => <option key={key} value={key}>{statusLabel(key)}</option>)}</select></Field>
        <Field label={t('study.originalSemesterField')}><input type="number" min="1" max="60" step="1" value={draft.originalSemester ?? ''} onChange={e => setDraft({ ...draft, originalSemester: e.target.value === '' ? null : e.target.valueAsNumber })} /></Field>
        <Field label={t('study.plannedSemester')}><select disabled={draft.status === 'passed'} value={draft.semester ?? ''} onChange={e => setDraft({ ...draft, semester: e.target.value === '' ? null : Number(e.target.value) })}>
          <option value="">{t('study.unassigned')}</option>
          {draft.semester !== null && !numbers.includes(draft.semester) && <option value={draft.semester}>{t('study.semesterOutside', { n: draft.semester })}</option>}
          {numbers.map(n => <option key={n} value={n}>{t('study.semesterN', { n })}</option>)}
        </select></Field>
      </div>
      {error && <p className="study-error" role="alert">{error}</p>}
      <div className="study-actions"><button type="submit">{t('study.saveModule')}</button><button type="button" className="study-secondary" onClick={() => { if (!dirty || window.confirm(t('study.discardModule'))) onCancel() }}>{t('study.cancel')}</button></div>
    </fieldset>
  </form>
}

function ModuleList({ document, focusModules, disabled, onEdit, onRemove }: { document: OrganizerDocument; focusModules: readonly StudyModule[]; disabled: boolean; onEdit: (m: OrganizerModule) => void; onRemove: (m: OrganizerModule) => void }) {
  const { t, formatNumber } = useI18n()
  const cp = (value: number) => formatNumber(value, { maximumFractionDigits: 1 })
  const [filter, setFilter] = useState('all')
  const list = document.modules.filter(m => filter === 'all' || (filter === 'passed' ? m.status === 'passed' : filter === 'planned' ? m.status !== 'passed' && m.semester !== null : m.status !== 'passed'))
  return <>
    <Field label={t('study.showModules')}><select value={filter} onChange={e => setFilter(e.target.value)}><option value="all">{t('study.filterAll')}</option><option value="open">{t('study.filterOpen')}</option><option value="passed">{t('study.filterPassed')}</option><option value="planned">{t('study.filterPlanned')}</option></select></Field>
    {!document.modules.length && <p>{t('study.emptyModules')}</p>}
    {!!document.modules.length && !list.length && <p>{t('study.emptyFilter')}</p>}
    <ul className="study-modules">{list.map(m => {
      const linked = focusModules.find(f => f.id === m.focusModuleId)
      return <li key={m.id} className={`study-card study-status-${m.status}`}><div>
        <h3>{m.name}</h3><p><strong>{t('study.moduleMeta', { credits: cp(m.credits), status: statusLabel(m.status) })}</strong> · {categoryLabel(m.category)}</p>
        <p>{m.status === 'passed' ? t('study.completedNotPlanned') : m.semester === null ? t('study.notAssigned') : t('study.plannedFor', { n: m.semester })}</p>
        {m.focusModuleId && <p>{linked ? <Link to={`/timetable/modules/${linked.id}`}>{t('study.openFocus')}</Link> : t('study.focusMissing')}
          {linked && (linked.name !== m.name || linked.creditPoints !== m.credits) && t('study.focusDiffers')}</p>}
      </div><div className="study-actions"><button type="button" className="study-secondary" disabled={disabled} onClick={() => onEdit(m)}>{t('study.edit')}<span className="sr-only">{t('study.namedAction', { name: m.name })}</span></button><button type="button" className="study-secondary" disabled={disabled} onClick={() => onRemove(m)}>{t('study.remove')}<span className="sr-only">{t('study.namedAction', { name: m.name })}</span></button></div></li>
    })}</ul>
  </>
}

export function SemesterPlan({ document, onEdit, disabled = false }: { document: OrganizerDocument; onEdit?: (module: OrganizerModule) => void; disabled?: boolean }) {
  const { t, formatNumber } = useI18n()
  const cp = (value: number) => formatNumber(value, { maximumFractionDigits: 1 })
  const numbers = semesterNumbers(document.profile)
  const outstanding = document.modules.filter(m => m.status !== 'passed')
  const outside = outstanding.filter(m => m.semester !== null && !numbers.includes(m.semester))
  const unassigned = outstanding.filter(m => m.semester === null)
  return <>
    {!!outside.length && <p className="study-warning">{t('study.outsidePeriod', { list: outside.map(m => t('study.outsideItem', { name: m.name, semester: m.semester ?? '' })).join(', ') })}</p>}
    <div className="study-semesters">{numbers.map(n => <section className="study-card" key={n} aria-label={t('study.subjectSemester', { n })}>
      <h3>{t('study.subjectSemester', { n })}{n === document.profile.currentSemester ? t('study.currentMark') : ''}</h3><strong>{t('study.creditsValue', { value: cp(semesterLoad(document.modules, n)) })}</strong>
      {outstanding.some(m => m.semester === n) ? <ul className={onEdit ? 'study-planning-assigned' : undefined}>{outstanding.filter(m => m.semester === n).map(m => <li key={m.id}>{onEdit ? <StudyModuleTile module={m} onEdit={onEdit} disabled={disabled} /> : <>{m.name} · {t('study.creditsValue', { value: cp(m.credits) })} · {statusLabel(m.status)}</>}</li>)}</ul> : <p>{t('study.noModulesAssigned')}</p>}
    </section>)}</div>
    <p><strong>{t('study.unassignedLead')}</strong> {unassigned.length ? onEdit ? t('study.unassignedCount', { count: unassigned.length }) : unassigned.map(m => t('study.unassignedItem', { name: m.name, credits: cp(m.credits) })).join(', ') : t('study.noOpenAssignments')}</p>
    {onEdit && !!unassigned.length && <ul className="study-planning-modules" aria-label={t('study.unassignedModules')}>{unassigned.map(m => <li key={m.id}><StudyModuleTile module={m} onEdit={onEdit} disabled={disabled} /></li>)}</ul>}
    {onEdit && !!outside.length && <ul className="study-planning-modules" aria-label={t('study.outsideModules')}>{outside.map(m => <li key={m.id}><StudyModuleTile module={m} onEdit={onEdit} disabled={disabled} /></li>)}</ul>}
  </>
}
