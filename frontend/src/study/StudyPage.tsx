import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import SiteHeader from '../shell/SiteHeader'
import { useModules } from '../modules/useModules'
import type { StudyModule } from '../modules/module.types'
import { OrganizerRepository, ORGANIZER_STORAGE_KEY } from './organizer.repository'
import { acceptSemesterProposal, CATEGORIES, changeModuleStatus, normalizeProfile, originalSemesterOf, parseOrganizer, proposeSemesters, semesterLoad,
  semesterNumbers, STATUSES, studyProgress, type OrganizerDocument, type OrganizerModule, type SemesterProposal, type StudyProfile } from './organizer'
import './study.css'
import StudyImageImport from './StudyImageImport'
import StudyPlanGraph, { StudyModuleTile } from './StudyPlanGraph'

const cp = (value: number) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 }).format(value)
const message = (error: unknown) => error instanceof Error ? error.message : 'Speichern nicht möglich. Deine Eingaben bleiben erhalten.'
function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="study-field"><span>{label}</span>{children}</label>
}

/** Same boundary as planning settings: links and page unload, not browser-history SPA navigation. */
function useUnsavedWarning(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return
    const unload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    const link = (event: MouseEvent) => {
      if (!(event.target instanceof Element) || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
      const anchor = event.target.closest('a[href]')
      if (!anchor || anchor.getAttribute('href')?.startsWith('#') || anchor.getAttribute('target') === '_blank') return
      if (!window.confirm('Ungespeicherte Organizer-Eingaben verwerfen und die Seite verlassen?')) { event.preventDefault(); event.stopPropagation() }
    }
    window.addEventListener('beforeunload', unload)
    window.document.addEventListener('click', link, true)
    return () => { window.removeEventListener('beforeunload', unload); window.document.removeEventListener('click', link, true) }
  }, [dirty])
}

export default function StudyPage() {
  const [repository] = useState(() => new OrganizerRepository())
  const [document, setDocument] = useState<OrganizerDocument | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [externalChange, setExternalChange] = useState(false)
  const [proposal, setProposal] = useState<SemesterProposal | null>(null)
  const [editing, setEditing] = useState<OrganizerModule | 'new' | null>(null)
  const [importOpen, setImportOpen] = useState(false)
  const [studyView, setStudyView] = useState<'overview' | 'planning'>('overview')
  const modules = useModules()
  const editorRef = useRef<HTMLElement>(null)
  const errorRef = useRef<HTMLParagraphElement>(null)
  function load() {
    try {
      setDocument(repository.load()); setError(''); setExternalChange(false); setProposal(null); setEditing(null); setImportOpen(false)
      setNotice('Organizer geladen.')
    } catch (cause) { setError(`Organizer konnte nicht geladen werden. ${message(cause)}`) }
  }
  useEffect(() => {
    load()
    const onStorage = (event: StorageEvent) => {
      if (event.key === ORGANIZER_STORAGE_KEY || event.key === null) setExternalChange(true)
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
    // Repository is fixed for this mounted page. Loading must not follow draft edits.
  }, [repository])
  useEffect(() => { if (error) errorRef.current?.focus() }, [error])
  useEffect(() => {
    if (editing) editorRef.current?.querySelector<HTMLInputElement | HTMLSelectElement>('input, select')?.focus()
  }, [editing])
  function save(candidate: OrganizerDocument, expected: OrganizerDocument | null = document): boolean {
    if (!document) return false
    try {
      const saved = repository.save(candidate, expected ?? document)
      setDocument(saved); setError(''); setNotice('Gespeichert.'); setProposal(null)
      return true
    } catch (cause) { setError(message(cause)); setNotice(''); return false }
  }
  function reload() {
    if (window.confirm('Aktuellen Speicherstand laden? Ungespeicherte Formulareingaben und Vorschläge werden verworfen.')) load()
  }
  function openEditor(next: OrganizerModule | 'new') {
    if (editing && !window.confirm('Offenes Modulformular verwerfen und einen anderen Eintrag öffnen?')) return
    setEditing(next)
  }
  const progress = document ? studyProgress(document) : null
  return <div className="study-shell">
    <a className="study-skip" href="#study-main">Zum Studium springen</a>
    <SiteHeader />
    <main className="study-page" id="study-main" lang="de">
      <header className="study-heading"><div><p className="study-eyebrow">Dein Studienorganizer</p><h1>Studium</h1>
        <p>Behalte deinen Fortschritt im Blick. Plane ein Semester nach dem anderen.</p></div>
        <nav aria-label="Studium"><a href="#study-modules">Module</a><a href="#study-workspace" onClick={() => setStudyView('overview')}>Studienübersicht</a><a href="#study-workspace" onClick={() => setStudyView('planning')}>Meine Semesterplanung</a><Link to="/timetable/calendar">Kalender</Link></nav>
      </header>
      <p className="study-local">Lokal in diesem Browser gespeichert, keinem Konto zugeordnet. Keine Synchronisierung. Beim Löschen der Browserdaten gehen diese Daten verloren.</p>
      {error && <p ref={errorRef} tabIndex={-1} className="study-error" role="alert">{error}</p>}
      <p role="status" className="study-notice">{notice}</p>
      {externalChange && <p className="study-error" role="alert">Ein anderer Tab hat den Speicher geändert. Lade den aktuellen Stand, bevor du weiter speicherst.</p>}
      <button type="button" className="study-secondary" onClick={reload}>Aktuellen Stand neu laden</button>
      {!document && !error && <p>Lade Organizer …</p>}
      {document && progress && <>
        <section className="study-metrics" aria-label="Studienfortschritt">
          <div><strong>{cp(progress.passed)} CP</strong><span>bestanden</span></div>
          <div><strong>{cp(progress.open)} CP</strong><span>offen in deiner Modulliste</span></div>
          <div><strong>{progress.remaining === null ? 'Unbekannt' : `${cp(progress.remaining)} CP`}</strong><span>bis zum eingetragenen Abschlussziel</span></div>
          <div><strong>{progress.percent === null ? 'Noch offen' : `${progress.percent} %`}</strong><span>des selbst eingetragenen CP-Ziels</span></div>
        </section>
        {document.profile.totalCredits !== null && <progress aria-label="Bestandene CP im Verhältnis zum eingetragenen CP-Ziel" max={document.profile.totalCredits} value={Math.min(progress.passed, document.profile.totalCredits)} />}
        {document.profile.totalCredits === null && <p>Trage im Studienprofil die benötigten Gesamt-CP ein, um den Abschlussfortschritt zu sehen. Die erfasste Modulliste ist kein vollständiger Studienkatalog.</p>}
        {document.profile.totalCredits !== null && progress.recorded > document.profile.totalCredits && <p className="study-warning">Deine erfassten Module umfassen mehr CP als dein Abschlussziel. Prüfe Zuordnungen und Anrechenbarkeit; es erfolgt keine automatische Anerkennung.</p>}
        <details className="study-profile" open={!document.profile.program || undefined}>
          <summary>Studienprofil {document.profile.program && `· ${document.profile.program}`}</summary>
          <ProfileForm key={JSON.stringify(document.profile)} profile={document.profile} disabled={externalChange}
            onSave={profile => save({ ...document, profile })} />
        </details>
        <section id="study-modules" className="study-section">
          <div className="study-section-heading"><h2>Deine Module</h2><div className="study-actions"><button type="button" disabled={externalChange} onClick={() => openEditor('new')}>Modul hinzufügen</button><button type="button" className="study-secondary" disabled={externalChange || importOpen} onClick={() => setImportOpen(true)}>Studienplan als Bild importieren</button></div></div>
          {importOpen && <StudyImageImport document={document} focusModules={modules.error ? [] : modules.modules} disabled={externalChange}
            onClose={() => setImportOpen(false)} onConfirm={(result, expected) => {
              if (!save(result.document, expected)) return false
              setImportOpen(false)
              setNotice(`Import abgeschlossen: ${result.added} neue Module, ${result.matched} bewusst zugeordnet (unverändert), ${result.skipped} übersprungen.`)
              return true
            }} />}
          <p>Vorhandene Focus-Module zuordnen oder einen eigenen Eintrag anlegen. Name und CP werden bei der Zuordnung übernommen und hier eigenständig gespeichert. Focus-Module bleiben unverändert.</p>
          {modules.error && <p className="study-error" role="alert">Focus-Module konnten nicht geladen werden. {modules.error.message} <button type="button" onClick={() => { void modules.reload().catch(() => undefined) }}>Focus-Module erneut laden</button></p>}
          <p className="study-warning">{document.confirmedCatalogId
            ? 'Ein geprüfter Katalog wurde beim Import bestätigt. Eigene Einträge und Leistungsstatus bleiben deine Angaben. Voraussetzungen, tatsächliche Angebote und Anerkennung werden nicht automatisch geprüft.'
            : 'Kein geprüfter Modulkatalog: Kategorie, CP und Status sind deine Angaben. Voraussetzungen, Angebotssemester und Anerkennung sind unbekannt.'}</p>
          {editing && <section ref={editorRef} className="study-card" aria-label="Modul bearbeiten">
            <ModuleForm key={typeof editing === 'string' ? editing : editing.id} entry={editing === 'new' ? null : editing}
              focusModules={modules.modules} focusReady={modules.hasLoaded && !modules.error && !modules.isLoading}
              document={document} disabled={externalChange} onCancel={() => setEditing(null)} onSave={entry => {
                const exists = document.modules.some(m => m.id === entry.id)
                if (save({ ...document, modules: exists ? document.modules.map(m => m.id === entry.id ? entry : m) : [...document.modules, entry] })) setEditing(null)
              }} />
          </section>}
          <details className="study-module-management"><summary>Modulliste verwalten ({document.modules.length})</summary>
          <ModuleList document={document} focusModules={modules.modules} disabled={externalChange} onEdit={openEditor} onRemove={entry => {
            if (window.confirm(`„${entry.name}“ aus dem Organizer entfernen? CP und Semesterzuordnung dieses Eintrags werden entfernt. Das Focus-Modul und Kalenderdaten bleiben erhalten.`)) {
              if (save({ ...document, modules: document.modules.filter(m => m.id !== entry.id) }) && editing !== 'new' && editing?.id === entry.id) setEditing(null)
            }
          }} />
          </details>
        </section>
        <div id="study-workspace" className="study-workspace">
          <div className="study-view-switch" role="group" aria-label="Ansicht des Studienplans">
            <button type="button" className={studyView === 'overview' ? '' : 'study-secondary'} aria-pressed={studyView === 'overview'} aria-controls="study-overview-panel" onClick={() => setStudyView('overview')}>Studienübersicht</button>
            <button type="button" className={studyView === 'planning' ? '' : 'study-secondary'} aria-pressed={studyView === 'planning'} aria-controls="study-semesters" onClick={() => setStudyView('planning')}>Meine Semesterplanung</button>
          </div>
        <div id="study-overview-panel" hidden={studyView !== 'overview'}><StudyPlanGraph document={document} onEdit={openEditor} disabled={externalChange} /></div>
        <section id="study-semesters" className="study-section" hidden={studyView !== 'planning'}>
          <h2>Meine Semesterplanung</h2>
          <p>Fachsemester {document.profile.currentSemester} bis {document.profile.graduationSemester}. Ordne Module über „Bearbeiten“ zu. Bestandene Module sind ausgeschlossen.</p>
          <p className="study-warning">Manuelle Planung ohne geprüfte Voraussetzungen oder Angebotssemester. Die CP-Verteilung prüft weder Belegbarkeit noch Prüfungsordnung und ist keine Anmeldung.</p>
          <SemesterPlan document={document} onEdit={openEditor} disabled={externalChange} />
          <div className="study-actions"><button type="button" disabled={externalChange || !document.modules.some(m => m.status !== 'passed' && m.semester === null)} onClick={() => { setProposal(proposeSemesters(document)); setNotice('Vorschlag erstellt. Noch nichts gespeichert.') }}>Ungeplante Module verteilen</button></div>
          <p>Der Vorschlag verteilt nur noch nicht zugeordnete Module nach CP möglichst gleichmäßig. Bestehende Zuordnungen bleiben erhalten; neue Zuordnungen sind ungeprüft.</p>
          {proposal && <section className="study-card" aria-label="Unverbindlicher Semestervorschlag">
            <h3>Vorschlag prüfen</h3><ul>{proposal.assignments.map(a => <li key={a.id}>{document.modules.find(m => m.id === a.id)?.name}: Fachsemester {a.semester}</li>)}</ul>
            <p>CP-Belastung nach Übernahme: {semesterNumbers(document.profile).map(n => `Semester ${n}: ${cp(semesterLoad(document.modules, n) + proposal.assignments.filter(a => a.semester === n).reduce((s, a) => s + document.modules.find(m => m.id === a.id)!.credits, 0))} CP`).join(' · ')}</p>
            <div className="study-actions"><button type="button" disabled={externalChange} onClick={() => {
              try { save(acceptSemesterProposal(document, proposal)) } catch (cause) { setError(message(cause)) }
            }}>Vorschlag bestätigen und speichern</button><button type="button" className="study-secondary" onClick={() => { setProposal(null); setNotice('Vorschlag verworfen. Nichts gespeichert.') }}>Verwerfen</button></div>
          </section>}
        </section>
        </div>
        <section className="study-section"><h2>Dein Stundenplan</h2>
          <p>Nutze den bestehenden Focus-Kalender für Vorlesungen, Übungen und Lernzeiten. Unter „Feste Termine“ kannst du wöchentliche Verpflichtungen mit Gültigkeitszeitraum und Ausnahmen eintragen.</p>
          <div className="study-actions"><Link to="/timetable/calendar">Kalender öffnen</Link><Link to="/timetable/settings">Vorlesungen und feste Termine verwalten</Link><Link to="/timetable/modules">Focus-Module verwalten</Link></div>
          <p>Ein Organizer-Eintrag erzeugt keinen Kalendertermin und keine Änderung am Lernplan. Für Modulbezüge in Terminen verwendest du ein zugeordnetes Focus-Modul.</p>
        </section>
      </>}
    </main>
  </div>
}

function ProfileForm({ profile, disabled, onSave }: { profile: StudyProfile; disabled: boolean; onSave: (profile: StudyProfile) => boolean }) {
  const [draft, setDraft] = useState(profile)
  const [error, setError] = useState('')
  useUnsavedWarning(JSON.stringify(draft) !== JSON.stringify(profile))
  function submit(event: FormEvent) {
    event.preventDefault()
    try { onSave(normalizeProfile(draft)); setError('') } catch (cause) { setError(message(cause)) }
  }
  return <form onSubmit={submit}>
    <fieldset disabled={disabled}><legend>Deine Studienangaben</legend>
      <button type="button" className="study-secondary" onClick={() => setDraft({ ...draft, university: 'TU Darmstadt', program: 'Bachelor Maschinenbau – Sustainable Engineering', regulations: 'PO 2021', regulationsConfirmed: false })}>Beispiel TU Darmstadt übernehmen</button>
      <p>Das Beispiel setzt nur Universität, Studiengang und PO-Auswahl. PO 2021 ist zunächst unbestätigt; es werden keine Module oder Regeln geladen.</p>
      <div className="study-grid">
        <Field label="Universität"><input value={draft.university} maxLength={160} onChange={e => setDraft({ ...draft, university: e.target.value })} /></Field>
        <Field label="Studiengang"><input value={draft.program} maxLength={160} onChange={e => setDraft({ ...draft, program: e.target.value })} /></Field>
        <Field label="Prüfungsordnung"><input value={draft.regulations} maxLength={160} placeholder="z. B. PO 2021" onChange={e => setDraft({ ...draft, regulations: e.target.value, regulationsConfirmed: false })} /></Field>
        <label className="study-check"><input type="checkbox" checked={draft.regulationsConfirmed} onChange={e => setDraft({ ...draft, regulationsConfirmed: e.target.checked })} />Ich habe geprüft, dass diese PO für mich gilt.</label>
        <Field label="Aktuelles Fachsemester"><input required type="number" min="1" max="60" step="1" value={draft.currentSemester} onChange={e => setDraft({ ...draft, currentSemester: e.target.valueAsNumber })} /></Field>
        <Field label="Gewünschtes Abschlusssemester"><input required type="number" min={draft.currentSemester} max="60" step="1" value={draft.graduationSemester} onChange={e => setDraft({ ...draft, graduationSemester: e.target.valueAsNumber })} /></Field>
        <Field label="Benötigte Gesamt-CP (optional, selbst geprüft)"><input type="number" min="0.1" max="1000" step="0.1" value={draft.totalCredits ?? ''} onChange={e => setDraft({ ...draft, totalCredits: e.target.value === '' ? null : e.target.valueAsNumber })} /></Field>
        <Field label="Aktueller Notenschnitt (optional)"><input type="number" min="0.01" max="100" step="any" value={draft.averageGrade ?? ''} onChange={e => setDraft({ ...draft, averageGrade: e.target.value === '' ? null : e.target.valueAsNumber })} /></Field>
      </div>
      <p>{draft.regulationsConfirmed ? 'PO von dir bestätigt; Regeln und Katalog weiterhin ungeprüft.' : 'Prüfungsordnung noch zu bestätigen.'} Der Notenschnitt wird nur gespeichert, nicht berechnet. Eine Notenskala wird nicht vorausgesetzt.</p>
      {error && <p role="alert" className="study-error">{error}</p>}
      <button type="submit">Studienprofil speichern</button>
    </fieldset>
  </form>
}

function ModuleForm({ entry, focusModules, focusReady, document, disabled, onSave, onCancel }: {
  entry: OrganizerModule | null; focusModules: readonly StudyModule[]; focusReady: boolean; document: OrganizerDocument; disabled: boolean
  onSave: (entry: OrganizerModule) => void; onCancel: () => void
}) {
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
  return <form onSubmit={submit}><h3>{entry ? 'Modul bearbeiten' : 'Modul hinzufügen'}</h3>
    <p>Tatsächlich geplant: {draft.semester === null ? 'noch offen' : `Fachsemester ${draft.semester}`}. Ursprünglich empfohlen: {draft.originalSemester === null || draft.originalSemester === undefined ? 'unbekannt' : `Fachsemester ${draft.originalSemester}`}.</p>
    <fieldset disabled={disabled}><legend>Modulangaben</legend>
      <Field label="Vorhandenes Focus-Modul zuordnen (optional)"><select value={draft.focusModuleId ?? ''} onChange={e => {
        const selected = focusModules.find(m => m.id === e.target.value)
        setDraft({ ...draft, focusModuleId: selected?.id ?? null, ...(selected ? { name: selected.name, credits: selected.creditPoints } : {}) })
      }}>
        <option value="">Eigener Organizer-Eintrag</option>
        {draft.focusModuleId && !available.some(m => m.id === draft.focusModuleId) && <option value={draft.focusModuleId}>Bisherige Zuordnung (Focus-Modul nicht verfügbar)</option>}
        {available.map(m => <option key={m.id} value={m.id} disabled={!focusReady}>{m.name} · {cp(m.creditPoints)} CP</option>)}
      </select></Field>
      {!focusReady && <p>Focus-Modulliste derzeit nicht verfügbar. Eigene Einträge und bestehende Zuordnungen bleiben nutzbar.</p>}
      <div className="study-grid">
        <Field label="Modulname"><input required maxLength={160} value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} /></Field>
        <Field label="CP"><input required type="number" min="0.1" max="60" step="0.1" value={Number.isFinite(draft.credits) ? draft.credits : ''} onChange={e => setDraft({ ...draft, credits: e.target.valueAsNumber })} /></Field>
        <Field label="Kategorie"><select value={draft.category} onChange={e => setDraft({ ...draft, category: e.target.value as OrganizerModule['category'] })}>{Object.entries(CATEGORIES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></Field>
        <Field label="Status"><select value={draft.status} onChange={e => setDraft(changeModuleStatus({ ...draft, id: entry?.id ?? 'draft' }, e.target.value as OrganizerModule['status']))}>{Object.entries(STATUSES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></Field>
        <Field label="Ursprünglich empfohlenes Fachsemester (Grafik)"><input type="number" min="1" max="60" step="1" value={draft.originalSemester ?? ''} onChange={e => setDraft({ ...draft, originalSemester: e.target.value === '' ? null : e.target.valueAsNumber })} /></Field>
        <Field label="Geplantes Fachsemester"><select disabled={draft.status === 'passed'} value={draft.semester ?? ''} onChange={e => setDraft({ ...draft, semester: e.target.value === '' ? null : Number(e.target.value) })}>
          <option value="">Noch nicht zugeordnet</option>
          {draft.semester !== null && !numbers.includes(draft.semester) && <option value={draft.semester}>Semester {draft.semester} (außerhalb des Planungszeitraums)</option>}
          {numbers.map(n => <option key={n} value={n}>Semester {n}</option>)}
        </select></Field>
      </div>
      {error && <p className="study-error" role="alert">{error}</p>}
      <div className="study-actions"><button type="submit">Modul speichern</button><button type="button" className="study-secondary" onClick={() => { if (!dirty || window.confirm('Ungespeicherte Moduleingaben verwerfen?')) onCancel() }}>Abbrechen</button></div>
    </fieldset>
  </form>
}

function ModuleList({ document, focusModules, disabled, onEdit, onRemove }: { document: OrganizerDocument; focusModules: readonly StudyModule[]; disabled: boolean; onEdit: (m: OrganizerModule) => void; onRemove: (m: OrganizerModule) => void }) {
  const [filter, setFilter] = useState('all')
  const list = document.modules.filter(m => filter === 'all' || (filter === 'passed' ? m.status === 'passed' : filter === 'planned' ? m.status !== 'passed' && m.semester !== null : m.status !== 'passed'))
  return <>
    <Field label="Module anzeigen"><select value={filter} onChange={e => setFilter(e.target.value)}><option value="all">Alle Module</option><option value="open">Noch nicht bestanden</option><option value="passed">Bestanden</option><option value="planned">Einem Semester zugeordnet</option></select></Field>
    {!document.modules.length && <p>Noch keine Module. Füge zuerst ein vorhandenes Focus-Modul oder einen eigenen Eintrag hinzu.</p>}
    {!!document.modules.length && !list.length && <p>Keine Module in dieser Ansicht.</p>}
    <ul className="study-modules">{list.map(m => {
      const linked = focusModules.find(f => f.id === m.focusModuleId)
      return <li key={m.id} className={`study-card study-status-${m.status}`}><div>
        <h3>{m.name}</h3><p><strong>{cp(m.credits)} CP · {STATUSES[m.status]}</strong> · {CATEGORIES[m.category]}</p>
        <p>{m.status === 'passed' ? 'Abgeschlossen · nicht im Semesterplan' : m.semester === null ? 'Noch keinem Semester zugeordnet' : `Geplant für Fachsemester ${m.semester}`}</p>
        {m.focusModuleId && <p>{linked ? <Link to={`/timetable/modules/${linked.id}`}>Focus-Modul öffnen</Link> : 'Zugeordnetes Focus-Modul nicht verfügbar. Organizer-Eintrag bleibt erhalten.'}
          {linked && (linked.name !== m.name || linked.creditPoints !== m.credits) && ' · Angaben unterscheiden sich vom Focus-Modul. Bei Bedarf im Organizer bearbeiten.'}</p>}
      </div><div className="study-actions"><button type="button" className="study-secondary" disabled={disabled} onClick={() => onEdit(m)}>Bearbeiten<span className="sr-only">: {m.name}</span></button><button type="button" className="study-secondary" disabled={disabled} onClick={() => onRemove(m)}>Entfernen<span className="sr-only">: {m.name}</span></button></div></li>
    })}</ul>
  </>
}

export function SemesterPlan({ document, onEdit, disabled = false }: { document: OrganizerDocument; onEdit?: (module: OrganizerModule) => void; disabled?: boolean }) {
  const numbers = semesterNumbers(document.profile)
  const outstanding = document.modules.filter(m => m.status !== 'passed')
  const outside = outstanding.filter(m => m.semester !== null && !numbers.includes(m.semester))
  const unassigned = outstanding.filter(m => m.semester === null)
  return <>
    {!!outside.length && <p className="study-warning">Außerhalb deines aktuellen Planungszeitraums: {outside.map(m => `${m.name} (Semester ${m.semester})`).join(', ')}. Die Zuordnungen bleiben erhalten. Bitte über „Bearbeiten“ prüfen.</p>}
    <div className="study-semesters">{numbers.map(n => <section className="study-card" key={n} aria-label={`Fachsemester ${n}`}>
      <h3>Fachsemester {n}{n === document.profile.currentSemester ? ' · aktuell' : ''}</h3><strong>{cp(semesterLoad(document.modules, n))} CP</strong>
      {outstanding.some(m => m.semester === n) ? <ul className={onEdit ? 'study-planning-assigned' : undefined}>{outstanding.filter(m => m.semester === n).map(m => <li key={m.id}>{onEdit ? <StudyModuleTile module={m} onEdit={onEdit} disabled={disabled} /> : <>{m.name} · {cp(m.credits)} CP · {STATUSES[m.status]}</>}</li>)}</ul> : <p>Noch keine Module zugeordnet.</p>}
    </section>)}</div>
    <p><strong>Noch nicht zugeordnet:</strong> {unassigned.length ? onEdit ? `${unassigned.length} Module. Wähle ein Modul, um sein geplantes Fachsemester festzulegen.` : unassigned.map(m => `${m.name} (${cp(m.credits)} CP)`).join(', ') : 'Keine offenen Zuordnungen.'}</p>
    {onEdit && !!unassigned.length && <ul className="study-planning-modules" aria-label="Module ohne persönliche Semesterzuordnung">{unassigned.map(m => <li key={m.id}><StudyModuleTile module={m} onEdit={onEdit} disabled={disabled} /></li>)}</ul>}
    {onEdit && !!outside.length && <ul className="study-planning-modules" aria-label="Module außerhalb des persönlichen Planungszeitraums">{outside.map(m => <li key={m.id}><StudyModuleTile module={m} onEdit={onEdit} disabled={disabled} /></li>)}</ul>}
  </>
}
