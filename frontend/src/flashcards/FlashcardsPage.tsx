import { useEffect, useRef, useState } from 'react'
import SiteHeader from '../shell/SiteHeader'
import { useModules } from '../modules/useModules'
import { MAX_BACKUP_BYTES, type BackupPreview } from './preview'
import { FlashcardsRepository, deckCards, type ImportCheck, type ImportSummary, type StoredImport } from './repository'
import CardContent from './CardContent'
import './flashcards.css'
import LearningSession, { useStudyClock } from './LearningSession'
import { learningStats, type LearningDeck } from './learning'
import type { StudyScope } from './mobile/learning/session'
import DeckTools, { CardEditor, ProgressPanel, Field } from './DeckTools'
import { HistoryPanel, ExamPanel } from './PracticeExam'
import { activeCards, activeDeck, examPriorities } from './catalog'
import WorkspaceTransfer from './WorkspaceTransfer'
import { Link, useSearchParams } from 'react-router-dom'
import { deckTarget, enterStudy } from './navigation'

const message = (cause: unknown) => cause instanceof Error ? cause.message : 'Die Datei konnte nicht verarbeitet werden.'
const date = (timestamp: number | string | null) => timestamp === null ? 'Nicht vorhanden' : new Date(timestamp).toLocaleString('de-DE')

export function PreviewContent({ preview, check }: { preview: BackupPreview; check: ImportCheck }) {
  const b = preview.backup
  return <div className="cards-preview" role="region" aria-label="Importvorschau"><h3>{preview.filename}</h3>
    <p>lernkarten-backup v{preview.originalVersion ?? 3} · Export vom {date(b.exportedAt)}{preview.originalVersion && preview.originalVersion < 3 ? ' · Übernahme nach belegten mobilen Kompatibilitätsregeln in v3, Original bleibt erhalten.' : ''}</p>
    <dl className="cards-metrics">
      {[[b.decks.length, 'Stapel'], [b.cards.length, 'Karten'], [b.settings.length, 'Einstellungen'],
        [b.reviews.length, 'Bewertungen'], [b.schedules.length, 'FSRS-Zustände'], [b.studySessions.length, 'Sitzungen'], [b.media.length, 'Bilder']].map(([count, label]) =>
        <div key={label}><dt>{label}</dt><dd>{count}</dd></div>)}
    </dl>
    <p className={check.kind === 'conflict' ? 'cards-error' : ''}>{check.messages.join(' ')}</p>
    <details><summary>Enthaltene Stapel</summary><ul>{b.decks.map(deck => <li key={deck.id}>{deck.name} · {b.cards.filter(card => card.deckId === deck.id).length} Karten</li>)}</ul></details>
    <p>Alle Daten werden gemeinsam übernommen. Gespeicherte FSRS-Termine und Lernstände bleiben unverändert.</p>
  </div>
}

function DeckDetails({ archive, deckId, repository, state, showCards = false, onLearn, onBrowse, busy, onChanged, onHistory, onExam }: {
  archive: StoredImport; deckId: number; repository: FlashcardsRepository; state: LearningDeck
  showCards?: boolean; onLearn: (scope: StudyScope) => void; onBrowse: () => void; busy: boolean
  onChanged: () => void; onHistory: () => void; onExam: () => void
}) {
  const { modules, error: moduleError, hasLoaded } = useModules()
  const [moduleId, setModuleId] = useState<string | null>(null)
  const [linkLoaded, setLinkLoaded] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [page, setPage] = useState(0)
  const [editing, setEditing] = useState<import('./mobile/model').BackupCard | null>(null)
  const [cardError, setCardError] = useState('')
  const [integrity, setIntegrity] = useState(''), [checking, setChecking] = useState(false)
  const now = useStudyClock()
  const stats = learningStats(state, now)
  const [scope, setScope] = useState<StudyScope>(() => state.base.deck.category === 'universitaet' ? (stats.dueNow > 0 ? 'review' : 'new') : 'mixed')
  const deck = activeDeck(state)
  const cards = deckCards(archive.backup, deckId)
  const ids = new Set(cards.map(card => card.id))
  const schedules = new Map(archive.backup.schedules.map(row => [row.cardId, row]))
  const reviews = archive.backup.reviews.filter(row => ids.has(row.cardId))
  const sessions = archive.backup.studySessions.filter(row => row.deckId === deckId)
  useEffect(() => {
    let active = true
    void repository.readModuleLink(archive.fingerprint, deckId).then(link => {
      if (active) { setModuleId(link?.moduleId ?? null); setLinkLoaded(true) }
    }).catch(cause => { if (active) setError(message(cause)) })
    return () => { active = false }
  }, [repository, archive.fingerprint, deckId])
  async function assign(value: string) {
    setSaving(true); setError(''); setNotice('')
    try {
      await repository.setModuleLink({ importId: archive.fingerprint, deckId, moduleId: value || null })
      setModuleId(value || null); setNotice('Zuordnung lokal gespeichert.')
    } catch (cause) { setError(message(cause)) }
    finally { setSaving(false) }
  }
  function download() {
    const url = URL.createObjectURL(new Blob([archive.source], { type: 'application/json' }))
    const anchor = document.createElement('a')
    anchor.href = url; anchor.download = 'lernkarten-backup-original.json'; anchor.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  async function downloadCurrent() {
    setError('')
    try {
      await repository.validateCurrent(archive.fingerprint)
      const current = await repository.readCurrent(archive.fingerprint)
      if (!current) throw new Error('Das Backup wurde nicht gefunden.')
      const url = URL.createObjectURL(new Blob([JSON.stringify({ ...current.backup, exportedAt: new Date().toISOString() }, null, 2)], { type: 'application/json' }))
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'lernkarten-backup-focus.json'; anchor.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (cause) { setError(message(cause)) }
  }
  return <section aria-label="Ausgewählter Stapel"><h2>{deck.name}</h2>
    <p>{cards.length} Karten · {stats.reviewCount} Bewertungen · {stats.sessionCount} Sitzungen</p>
    {!showCards && <><dl className="cards-metrics">
      <div><dt>Neue Karten</dt><dd>{stats.newTotal}</dd></div><div><dt>Heute neu verfügbar</dt><dd>{stats.newAvailable}</dd></div>
      <div><dt>Heute fällige Wiederholungen</dt><dd>{stats.dueToday}</dd></div><div><dt>Jetzt fällig</dt><dd>{stats.dueNow}</dd></div>
    </dl>
      {!state.visit && <Field label="Lernumfang"><select value={scope} disabled={busy} onChange={event => setScope(event.target.value as StudyScope)}>
        <option value="review">Fällige Wiederholungen</option><option value="new">Neue Karten lernen</option><option value="mixed">Wiederholungen und neue Karten</option>
      </select></Field>}
      <button className="cards-primary" type="button" disabled={busy} onClick={() => onLearn(scope)}>{state.visit ? 'Sitzung fortsetzen' : 'Jetzt lernen'}</button>
      <button type="button" disabled={busy} onClick={onBrowse}>Alle Karten ansehen</button>
      <button type="button" disabled={busy} onClick={onHistory}>Lerntage und freiwillig üben</button>
      <button type="button" disabled={busy} onClick={onExam}>Prüfungsmodus</button>
      <p className="cards-muted">Tageslimit {stats.limit} · Heute {stats.introducedToday} neue Karten eingeführt. Wiederholungen zählen nicht zum Limit.</p>
    </>}
    <ProgressPanel state={state} now={now} />
    <DeckTools key={`${state.importId}:${state.deckId}:${state.revision}`} archive={archive} state={state} repository={repository} onChanged={onChanged} />
    <details><summary>Modulzuordnung und Sicherung</summary>
    <label className="cards-file">Focus-Modul (optional)
      <select value={moduleId ?? ''} disabled={!linkLoaded || !hasLoaded || !!moduleError || saving} onChange={event => { void assign(event.target.value) }}>
        <option value="">Keine Zuordnung</option>
        {moduleId && !modules.some(row => row.id === moduleId) && <option value={moduleId}>Nicht mehr verfügbares Modul</option>}
        {modules.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
      </select>
    </label><p className="cards-muted">Die Zuordnung verändert weder das Modul noch dessen Lernplanung.</p>
    {moduleError && <p role="alert">Focus-Module sind derzeit nicht lesbar. Die Karteikarten bleiben verfügbar.</p>}
    {error && <p role="alert" className="cards-error">{error}</p>}<p role="status">{notice}</p>
    <button type="button" onClick={download}>Originalbackup herunterladen</button>
    <button type="button" onClick={() => { void downloadCurrent() }}>Aktuelles Backup herunterladen</button>
    <button type="button" disabled={checking} onClick={() => {
      setChecking(true); setIntegrity(''); setError('')
      void repository.validateCurrent(archive.fingerprint).then(async () => {
        const [current, original] = await Promise.all([repository.readCurrent(archive.fingerprint), repository.read(archive.fingerprint)])
        if (current && original) setIntegrity(`Datenprüfung erfolgreich. Originalarchiv und ursprüngliche Lernstände stimmen überein. Aktueller gesamter Datenbestand: ${current.backup.cards.length} Karten, ${current.backup.reviews.length} Bewertungen, ${current.backup.studySessions.length} Sitzungen, ${current.backup.media.length} Bilder. Original: ${original.backup.cards.length} Karten, ${original.backup.reviews.length} Bewertungen, ${original.backup.studySessions.length} Sitzungen. Es wurde kein Lernstand verändert.`)
      }).catch(cause => setError(message(cause))).finally(() => setChecking(false))
    }}>{checking ? 'Prüfe Original, Lernstände und Bilder …' : 'Datenintegrität prüfen'}</button>
    <p role="status">{integrity}</p>
    <details><summary>Gespeicherte Einstellungen und Sitzungen ansehen</summary><pre>{JSON.stringify({
      settings: archive.backup.settings.find(row => row.deckId === deckId), studySessions: sessions,
    }, null, 2)}</pre></details>
    </details>
    {showCards && <><h3>Karten ansehen</h3>
    {cardError && <p role="alert" className="cards-error">{cardError}</p>}
    {editing && <CardEditor key={editing.id} state={state} archive={archive} repository={repository} card={editing} onClose={() => setEditing(null)} onChanged={onChanged} />}
    {!cards.length && <p>Dieser Stapel enthält keine Karten.</p>}
    {cards.slice(page * 10, page * 10 + 10).map(card => <article className="cards-card" key={card.id}>
      <h4>Karte {card.id}{card.topic ? ` · ${card.topic}` : ''}</h4>
      <button type="button" onClick={() => setEditing(card)}>Karte {card.id} bearbeiten</button>
      <button type="button" onClick={() => {
        if (!window.confirm(`Karte ${card.id} aus der aktiven Ansicht entfernen? Der Lernstand bleibt wiederherstellbar.`)) return
        void repository.catalogCommand(state.importId, state.deckId, { kind: 'delete-card', expectedRevision: state.revision, actionId: crypto.randomUUID(), cardId: card.id }).then(onChanged).catch(cause => setCardError(message(cause)))
      }}>Karte {card.id} entfernen</button>
      <div className="cards-sides"><div><h5>Vorderseite</h5><CardContent html={card.front} backup={archive.backup} cardId={card.id} side="front" /></div>
        <div><h5>Rückseite</h5><CardContent html={card.back} backup={archive.backup} cardId={card.id} side="back" /></div></div>
      <p>{['Neu', 'Lernen', 'Wiederholen', 'Erneut lernen'][schedules.get(card.id)!.state]} · Gespeicherter Termin: {date(schedules.get(card.id)!.dueAt)}</p>
      <details><summary>Aktueller Lernstand und Bewertungen</summary><pre>{JSON.stringify({ schedule: schedules.get(card.id), reviews: reviews.filter(row => row.cardId === card.id) }, null, 2)}</pre></details>
    </article>)}
    {cards.length > 10 && <nav aria-label="Kartenseiten"><button type="button" disabled={page === 0} onClick={() => setPage(page - 1)}>Vorherige Karten</button>
      <span>Seite {page + 1} von {Math.ceil(cards.length / 10)}</span><button type="button" disabled={(page + 1) * 10 >= cards.length} onClick={() => setPage(page + 1)}>Nächste Karten</button></nav>}</>}
  </section>
}

export default function FlashcardsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const search = searchParams.toString()
  const handledSearch = useRef<string | null>(null)
  const [repository] = useState(() => new FlashcardsRepository())
  const [imports, setImports] = useState<ImportSummary[]>([])
  const [learning, setLearning] = useState<LearningDeck[]>([])
  const now = useStudyClock()
  const [view, setView] = useState<'deck' | 'cards' | 'learn' | 'history' | 'exam'>('deck')
  const [creating, setCreating] = useState(false), [newName, setNewName] = useState(''), [newCategory, setNewCategory] = useState<'sprache'|'universitaet'>('universitaet')
  const [candidate, setCandidate] = useState<{ preview: BackupPreview; check: ImportCheck } | null>(null)
  const [confirmed, setConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [selection, setSelection] = useState<{ archive: StoredImport; deckId: number; state: LearningDeck } | null>(null)
  const generation = useRef(0)
  const selectionGeneration = useRef(0)
  const importLock = useRef(false)
  const studyLock = useRef(false)
  async function load() {
    const [entries, snapshot] = await Promise.all([repository.list(), repository.readPlanningSnapshot()])
    setImports(entries); setLearning(snapshot.states); setLoaded(true)
  }
  useEffect(() => { void load().catch(cause => setError(message(cause))) }, [repository])
  useEffect(() => {
    const refresh = () => { void load().catch(cause => setError(message(cause))) }
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [repository])
  useEffect(() => {
    if (handledSearch.current === search) return
    handledSearch.current = search
    const current = ++selectionGeneration.current
    let target: ReturnType<typeof deckTarget>
    try { target = deckTarget(search) }
    catch (cause) { setSelection(null); setView('deck'); setBusy(false); setError(message(cause)); return }
    setSelection(null); setView('deck'); setBusy(false)
    if (!target) return
    const selected = target
    // Consume a start intent before any async work. Reload/back can only resume, never restart.
    if (selected.action && selected.action !== 'resume') {
      const safe = new URLSearchParams({ import: selected.importId, deck: String(selected.deckId), study: 'resume' })
      handledSearch.current = safe.toString()
      setSearchParams(safe, { replace: true })
    }
    setError(''); setBusy(true)
    void (async () => {
      const snapshot = await repository.readPlanningSnapshot()
      const found = snapshot.states.find(state => state.importId === selected.importId && state.deckId === selected.deckId && !state.deleted)
      if (!found) throw new Error('Dieser Stapel ist nicht mehr verfügbar. Bitte wähle einen Stapel aus der Übersicht.')
      const archive = await repository.readCurrent(selected.importId)
      if (!archive) throw new Error('Das Backup dieses Stapels ist nicht mehr verfügbar.')
      if (current !== selectionGeneration.current) return
      const state = selected.action ? await enterStudy(repository, found, selected.action) : found
      if (current !== selectionGeneration.current) return
      setSelection({ archive, deckId: selected.deckId, state })
      setView(selected.action && state.visit ? 'learn' : 'deck')
      if (selected.action && !state.visit) setNotice('Zurzeit gibt es für diese Auswahl keine lernbaren Karten oder keine Sitzung zum Fortsetzen.')
    })().catch(cause => { if (current === selectionGeneration.current) setError(message(cause)) })
      .finally(() => { if (current === selectionGeneration.current) setBusy(false) })
  }, [repository, search, setSearchParams])
  async function select(file: File | undefined) {
    const current = ++generation.current
    setCandidate(null); setConfirmed(false); setError(''); setNotice('')
    if (!file) return
    setBusy(true)
    try {
      if (file.size > MAX_BACKUP_BYTES) throw new Error('Die Datei ist größer als 120 MiB. Es wird nichts übernommen.')
      const next = await repository.prepare(file.name, await file.text())
      if (current === generation.current) setCandidate(next)
    } catch (cause) { if (current === generation.current) setError(message(cause)) }
    finally { if (current === generation.current) setBusy(false) }
  }
  async function commit() {
    if (!candidate || !confirmed || candidate.check.kind !== 'new' || importLock.current) return
    importLock.current = true; setBusy(true); setError(''); setNotice('')
    try {
      const result = await repository.importBackup(candidate.preview, candidate.preview.fingerprint)
      setCandidate(null); setConfirmed(false)
      setNotice(result === 'imported' ? 'Backup vollständig importiert. Deine Stapel sind jetzt verfügbar.' : 'Dieser Datenbestand ist bereits vorhanden. Es wurde nichts doppelt angelegt.')
      try { await load() } catch (cause) { setError(`Import abgeschlossen, aber die Übersicht konnte nicht geladen werden: ${message(cause)}`) }
    } catch (cause) { setError(message(cause)); setConfirmed(false) }
    finally { importLock.current = false; setBusy(false) }
  }
  async function open(importId: string, deckId: number) {
    setBusy(false)
    const params = new URLSearchParams({ import: importId, deck: String(deckId) })
    handledSearch.current = params.toString(); setSearchParams(params)
    const current = ++selectionGeneration.current
    setError(''); setSelection(null)
    try {
      const [archive, snapshot] = await Promise.all([repository.readCurrent(importId), repository.readPlanningSnapshot()])
      if (!archive) throw new Error('Der Import wurde nicht gefunden. Bitte die Übersicht neu laden.')
      const state = snapshot.states.find(row => row.importId === importId && row.deckId === deckId && !row.deleted)
      if (!state) throw new Error('Dieser Stapel ist nicht mehr verfügbar.')
      if (current === selectionGeneration.current) { setSelection({ archive, deckId, state }); setView('deck') }
    } catch (cause) { if (current === selectionGeneration.current) setError(message(cause)) }
  }
  async function startLearning(scope: StudyScope) {
    if (!selection || studyLock.current) return
    const current = selectionGeneration.current
    studyLock.current = true; setBusy(true); setError('')
    try {
      const state = await enterStudy(repository, selection.state, scope)
      if (current !== selectionGeneration.current) return
      if (!state.visit) { setNotice('Zurzeit gibt es für diese Auswahl keine lernbaren Karten.'); return }
      const params = new URLSearchParams({ import: state.importId, deck: String(state.deckId), study: 'resume' })
      handledSearch.current = params.toString(); setSearchParams(params, { replace: true })
      setSelection({ ...selection, state }); setView('learn')
    } catch (cause) { setError(message(cause)) }
    finally { studyLock.current = false; setBusy(false) }
  }
  function exitLearning() {
    setView('deck')
    if (selection) void open(selection.archive.fingerprint, selection.deckId)
    void load().catch(cause => setError(message(cause)))
  }
  if (selection && view !== 'deck') return <div className="cards-shell"><SiteHeader /><main className="cards-page" lang="de">
    <Link to="/timetable">Zurück zu Heute</Link>{error && <p role="alert">{error}</p>}
    {view === 'learn' ? <LearningSession initial={selection.state} backup={selection.archive.backup} repository={repository} onExit={exitLearning} />
      : view === 'history' ? <HistoryPanel state={selection.state} backup={selection.archive.backup} repository={repository} onExit={exitLearning} />
      : view === 'exam' ? <ExamPanel state={selection.state} backup={selection.archive.backup} repository={repository} onExit={exitLearning} />
      : <><button type="button" onClick={() => setView('deck')}>Zur Stapelübersicht</button><DeckDetails key={`${selection.archive.fingerprint}:${selection.deckId}`} {...selection} repository={repository} showCards busy={busy} onLearn={scope => { void startLearning(scope) }} onBrowse={() => setView('cards')} onChanged={exitLearning} onHistory={() => setView('history')} onExam={() => setView('exam')} /></>}
  </main></div>
  return <div className="cards-shell"><SiteHeader /><main className="cards-page" lang="de">
    <header><p>Karteikarten 1.1</p><h1>Karteikarten</h1><p>Deine Stapel und Lernstände aus der iPhone-App.</p></header>
    <Link to="/timetable">Zurück zu Heute</Link>
    <aside className="cards-warning"><strong>Lokal in diesem Browser</strong><p>Keine Kontozuordnung oder Synchronisierung. Bewahre dein mobiles Backup auf: Beim Löschen der Browserdaten gehen auch diese Karteikarten verloren.</p></aside>
    <button type="button" onClick={() => setCreating(!creating)}>Neuen Stapel erstellen</button>
    <button type="button" onClick={() => { void repository.exportWorkspace().then(source => {
      const url = URL.createObjectURL(new Blob([source], { type: 'application/json' })), link = document.createElement('a'); link.href = url; link.download = 'focus-karteikarten-gesamtsicherung.json'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
    }).catch(cause => setError(message(cause))) }}>Focus-Gesamtsicherung herunterladen</button>
    <button type="button" onClick={() => { void repository.exportMobileAll().then(source => {
      const url = URL.createObjectURL(new Blob([source], {type:'application/json'})), link=document.createElement('a'); link.href=url; link.download='lernkarten-backup-alle-stapel.json'; link.click(); setTimeout(()=>URL.revokeObjectURL(url),1000)
    }).catch(cause=>setError(message(cause))) }}>Alle aktiven Stapel als mobiles Backup</button>
    {creating && <form className="cards-form" onSubmit={event => { event.preventDefault(); if (busy) return; setBusy(true); setError('')
      void repository.createDeck(newName, newCategory).then(async created => { setCreating(false); setNewName(''); await load(); await open(created.importId, created.deckId) }).catch(cause => setError(message(cause))).finally(() => setBusy(false))
    }}><Field label="Stapelname"><input required maxLength={500} value={newName} onChange={e => setNewName(e.target.value)} /></Field><Field label="Kategorie"><select value={newCategory} onChange={e => setNewCategory(e.target.value as 'sprache'|'universitaet')}><option value="universitaet">Universität</option><option value="sprache">Sprache</option></select></Field><button disabled={busy}>Stapel erstellen</button></form>}
    {error && <p role="alert" className="cards-error">{error}</p>}<p role="status">{notice}</p>
    <details className="cards-import-panel" open={!imports.length}><summary>Backup importieren</summary><section aria-label="Backup importieren">
      <label className="cards-file">JSON-Backup auswählen (Version 1–3, maximal 120 MiB)
        <input type="file" accept=".json,application/json" disabled={busy || !loaded} onChange={event => { void select(event.target.files?.[0]); event.target.value = '' }} />
      </label>
      {busy && <p role="status">Backup wird verarbeitet …</p>}
      {candidate && <><PreviewContent {...candidate} />
        {candidate.check.kind === 'new' && <><label className="cards-confirm"><input type="checkbox" checked={confirmed} disabled={busy} onChange={event => setConfirmed(event.target.checked)} />Dieses Backup vollständig in Karteikarten übernehmen.</label>
          <button type="button" disabled={!confirmed || busy} onClick={() => { void commit() }}>Jetzt vollständig importieren</button></>}
        <button type="button" disabled={busy} onClick={() => { setCandidate(null); setConfirmed(false) }}>Vorschau schließen</button></>}
      <p className="cards-muted">Focus-Module, Kalender und Lernpläne bleiben unverändert. Beim Import werden Lernstände weder neu berechnet noch zurückgesetzt.</p>
    </section></details>
    <WorkspaceTransfer repository={repository} onImported={() => { void load().catch(cause => setError(message(cause))) }} />
    <section aria-labelledby="cards-decks"><h2 id="cards-decks">Deine Stapel</h2>
      <button type="button" disabled={busy} onClick={() => { setError(''); void load().catch(cause => setError(message(cause))) }}>Übersicht neu laden</button>
      {!loaded && !error && <p>Lade Stapel …</p>}
      {loaded && !imports.some(row => row.decks.length) && <p>Noch keine Stapel übernommen. Wähle dein mobiles JSON-Backup aus.</p>}
      <div className="cards-grid">{imports.flatMap(entry => entry.decks.map(deck => {
        const state = learning.find(row => row.importId === entry.id && row.deckId === deck.id)
        if (state?.deleted) return null
        const stats = state ? learningStats(state, now) : null
        return <button type="button" className="cards-deck" key={`${entry.id}:${deck.id}`}
        aria-pressed={selection?.archive.fingerprint === entry.id && selection.deckId === deck.id} onClick={() => { void open(entry.id, deck.id) }}>
        <strong>{state ? activeDeck(state).name : deck.name}</strong><span>{stats?.cardCount ?? deck.cardCount} Karten · {state ? new Set([...state.base.reviews, ...state.reviews].filter(row => activeCards(state).some(card => card.id === row.cardId)).map(row => row.cardId)).size : deck.reviewedCount} bereits bewertet</span>
        <span>{stats?.reviewCount ?? deck.reviewCount} Bewertungen · {stats?.sessionCount ?? deck.sessionCount} Sitzungen</span>
        {stats && <span>{stats.newTotal} neu · {stats.newAvailable} heute neu verfügbar · {stats.dueToday} heute fällig ({stats.dueNow} jetzt)</span>}
        {state?.visit && <span>Sitzung fortsetzbar</span>}
      </button>}))}</div>
    </section>
    {!!learning.filter(state => state.deleted).length && <details><summary>Entfernte Stapel wiederherstellen</summary>{learning.filter(state => state.deleted).map(state => <button key={`${state.importId}:${state.deckId}`} type="button" onClick={() => { void repository.catalogCommand(state.importId, state.deckId, { kind: 'restore-deck', expectedRevision: state.revision, actionId: crypto.randomUUID() }).then(() => load()).catch(cause => setError(message(cause))) }}>{activeDeck(state).name} wiederherstellen</button>)}</details>}
    <details><summary>Prüfungsprioritäten nach mobiler Fachregel</summary>{examPriorities(learning, now).map(priority => <details key={priority.deckId}><summary>Rang {priority.rank} · {priority.score} / 100 · {priority.summary}</summary>{priority.factors.map(factor => <p key={factor.key}>{factor.label} · Gewicht {Math.round(factor.weight * 100)} % · {factor.detail}</p>)}</details>)}</details>
    {selection && !selection.state.deleted && <DeckDetails key={`${selection.archive.fingerprint}:${selection.deckId}`} {...selection} repository={repository} busy={busy} onLearn={scope => { void startLearning(scope) }} onBrowse={() => setView('cards')} onChanged={exitLearning} onHistory={() => setView('history')} onExam={() => setView('exam')} />}
  </main></div>
}
