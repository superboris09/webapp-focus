import { useEffect, useRef, useState } from 'react'
import SiteFooter from '../shell/SiteFooter'
import SiteHeader from '../shell/SiteHeader'
import { useModules } from '../modules/useModules'
import { useI18n } from '../i18n'
import { MAX_BACKUP_BYTES, type BackupPreview } from './preview'
import { FlashcardsRepository, deckCards, type ImportCheck, type ImportSummary, type StoredImport } from './repository'
import { openFlashcardsRepository } from '../learning-sync/openStores'
import AccountImportBanner from '../learning-sync/AccountImportBanner'
import { SESSION_CHANGED_EVENT } from '../identity/guestSession'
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
import { t } from '../i18n/translate'

const message = (cause: unknown) => cause instanceof Error ? cause.message : t('flashcards.page.processFailed')

export function PreviewContent({ preview, check }: { preview: BackupPreview; check: ImportCheck }) {
  const { t, formatDateTime } = useI18n()
  const date = (timestamp: number | string | null) => timestamp === null ? t('flashcards.page.notAvailable') : formatDateTime(timestamp)
  const b = preview.backup
  return <div className="cards-preview" role="region" aria-label={t('flashcards.preview.region')}><h3>{preview.filename}</h3>
    <p>{t('flashcards.preview.summary', { version: preview.originalVersion ?? 3, date: date(b.exportedAt) })}{preview.originalVersion && preview.originalVersion < 3 ? t('flashcards.preview.migrated') : ''}</p>
    <dl className="cards-metrics">
      {[[b.decks.length, t('flashcards.preview.decks')], [b.cards.length, t('flashcards.preview.cards')], [b.settings.length, t('flashcards.preview.settings')],
        [b.reviews.length, t('flashcards.preview.reviews')], [b.schedules.length, t('flashcards.preview.schedules')], [b.studySessions.length, t('flashcards.preview.sessions')], [b.media.length, t('flashcards.preview.images')]].map(([count, label]) =>
        <div key={String(label)}><dt>{label}</dt><dd>{count}</dd></div>)}
    </dl>
    <p className={check.kind === 'conflict' ? 'cards-error' : ''}>{check.messages.join(' ')}</p>
    <details><summary>{t('flashcards.preview.includedDecks')}</summary><ul>{b.decks.map(deck => <li key={deck.id}>{t('flashcards.preview.deckCards', { name: deck.name, count: b.cards.filter(card => card.deckId === deck.id).length })}</li>)}</ul></details>
    <p>{t('flashcards.preview.keepProgress')}</p>
  </div>
}

function DeckDetails({ archive, deckId, repository, state, showCards = false, onLearn, onBrowse, busy, onChanged, onHistory, onExam }: {
  archive: StoredImport; deckId: number; repository: FlashcardsRepository; state: LearningDeck
  showCards?: boolean; onLearn: (scope: StudyScope) => void; onBrowse: () => void; busy: boolean
  onChanged: () => void; onHistory: () => void; onExam: () => void
}) {
  const { t, formatDateTime } = useI18n()
  const date = (timestamp: number | string | null) => timestamp === null ? t('flashcards.page.notAvailable') : formatDateTime(timestamp)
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
  const fsrsLabels = [t('flashcards.deck.fsrsNew'), t('flashcards.deck.fsrsLearning'), t('flashcards.deck.fsrsReview'), t('flashcards.deck.fsrsRelearning')]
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
      setModuleId(value || null); setNotice(t('flashcards.deck.linkSaved'))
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
      if (!current) throw new Error(t('flashcards.deck.backupMissing'))
      const url = URL.createObjectURL(new Blob([JSON.stringify({ ...current.backup, exportedAt: new Date().toISOString() }, null, 2)], { type: 'application/json' }))
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'lernkarten-backup-focus.json'; anchor.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (cause) { setError(message(cause)) }
  }
  return <section aria-label={t('flashcards.deck.selected')}><h2>{deck.name}</h2>
    <p>{t('flashcards.deck.summary', { cards: cards.length, reviews: stats.reviewCount, sessions: stats.sessionCount })}</p>
    {!showCards && <><dl className="cards-metrics">
      <div><dt>{t('flashcards.deck.newCards')}</dt><dd>{stats.newTotal}</dd></div><div><dt>{t('flashcards.deck.newAvailableToday')}</dt><dd>{stats.newAvailable}</dd></div>
      <div><dt>{t('flashcards.deck.dueReviewsToday')}</dt><dd>{stats.dueToday}</dd></div><div><dt>{t('flashcards.deck.dueNow')}</dt><dd>{stats.dueNow}</dd></div>
    </dl>
      {!state.visit && <Field label={t('flashcards.deck.studyScope')}><select value={scope} disabled={busy} onChange={event => setScope(event.target.value as StudyScope)}>
        <option value="review">{t('flashcards.deck.dueReviews')}</option><option value="new">{t('flashcards.deck.learnNew')}</option><option value="mixed">{t('flashcards.deck.mixed')}</option>
      </select></Field>}
      <button className="cards-primary" type="button" disabled={busy} onClick={() => onLearn(scope)}>{state.visit ? t('flashcards.deck.resumeSession') : t('flashcards.deck.studyNow')}</button>
      <button type="button" disabled={busy} onClick={onBrowse}>{t('flashcards.deck.browseCards')}</button>
      <button type="button" disabled={busy} onClick={onHistory}>{t('flashcards.deck.historyPractice')}</button>
      <button type="button" disabled={busy} onClick={onExam}>{t('flashcards.deck.examMode')}</button>
      <p className="cards-muted">{t('flashcards.deck.dailyLimit', { limit: stats.limit, introduced: stats.introducedToday })}</p>
    </>}
    <ProgressPanel state={state} now={now} />
    <DeckTools key={`${state.importId}:${state.deckId}:${state.revision}`} archive={archive} state={state} repository={repository} onChanged={onChanged} />
    <details><summary>{t('flashcards.deck.moduleBackup')}</summary>
    <label className="cards-file">{t('flashcards.deck.focusModule')}
      <select value={moduleId ?? ''} disabled={!linkLoaded || !hasLoaded || !!moduleError || saving} onChange={event => { void assign(event.target.value) }}>
        <option value="">{t('flashcards.deck.noLink')}</option>
        {moduleId && !modules.some(row => row.id === moduleId) && <option value={moduleId}>{t('flashcards.deck.missingModule')}</option>}
        {modules.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
      </select>
    </label><p className="cards-muted">{t('flashcards.deck.linkNote')}</p>
    {moduleError && <p role="alert">{t('flashcards.deck.modulesUnreadable')}</p>}
    {error && <p role="alert" className="cards-error">{error}</p>}<p role="status">{notice}</p>
    <button type="button" onClick={download}>{t('flashcards.deck.downloadOriginal')}</button>
    <button type="button" onClick={() => { void downloadCurrent() }}>{t('flashcards.deck.downloadCurrent')}</button>
    <button type="button" disabled={checking} onClick={() => {
      setChecking(true); setIntegrity(''); setError('')
      void repository.validateCurrent(archive.fingerprint).then(async () => {
        const [current, original] = await Promise.all([repository.readCurrent(archive.fingerprint), repository.read(archive.fingerprint)])
        if (current && original) setIntegrity(t('flashcards.deck.integrityOk', { cards: current.backup.cards.length, reviews: current.backup.reviews.length, sessions: current.backup.studySessions.length, images: current.backup.media.length, originalCards: original.backup.cards.length, originalReviews: original.backup.reviews.length, originalSessions: original.backup.studySessions.length }))
      }).catch(cause => setError(message(cause))).finally(() => setChecking(false))
    }}>{checking ? t('flashcards.deck.checking') : t('flashcards.deck.checkIntegrity')}</button>
    <p role="status">{integrity}</p>
    <details><summary>{t('flashcards.deck.savedSettings')}</summary><pre>{JSON.stringify({
      settings: archive.backup.settings.find(row => row.deckId === deckId), studySessions: sessions,
    }, null, 2)}</pre></details>
    </details>
    {showCards && <><h3>{t('flashcards.deck.viewCards')}</h3>
    {cardError && <p role="alert" className="cards-error">{cardError}</p>}
    {editing && <CardEditor key={editing.id} state={state} archive={archive} repository={repository} card={editing} onClose={() => setEditing(null)} onChanged={onChanged} />}
    {!cards.length && <p>{t('flashcards.deck.noCards')}</p>}
    {cards.slice(page * 10, page * 10 + 10).map(card => <article className="cards-card" key={card.id}>
      <h4>{card.topic ? t('flashcards.deck.cardTitleTopic', { id: card.id, topic: card.topic }) : t('flashcards.deck.cardTitle', { id: card.id })}</h4>
      <button type="button" onClick={() => setEditing(card)}>{t('flashcards.deck.editCard', { id: card.id })}</button>
      <button type="button" onClick={() => {
        if (!window.confirm(t('flashcards.deck.confirmRemoveCard', { id: card.id }))) return
        void repository.catalogCommand(state.importId, state.deckId, { kind: 'delete-card', expectedRevision: state.revision, actionId: crypto.randomUUID(), cardId: card.id }).then(onChanged).catch(cause => setCardError(message(cause)))
      }}>{t('flashcards.deck.removeCard', { id: card.id })}</button>
      <div className="cards-sides"><div><h5>{t('flashcards.deck.front')}</h5><CardContent html={card.front} backup={archive.backup} cardId={card.id} side="front" /></div>
        <div><h5>{t('flashcards.deck.back')}</h5><CardContent html={card.back} backup={archive.backup} cardId={card.id} side="back" /></div></div>
      <p>{fsrsLabels[schedules.get(card.id)!.state]} · {t('flashcards.deck.savedDue', { date: date(schedules.get(card.id)!.dueAt) })}</p>
      <details><summary>{t('flashcards.deck.currentProgress')}</summary><pre>{JSON.stringify({ schedule: schedules.get(card.id), reviews: reviews.filter(row => row.cardId === card.id) }, null, 2)}</pre></details>
    </article>)}
    {cards.length > 10 && <nav aria-label={t('flashcards.deck.cardPages')}><button type="button" disabled={page === 0} onClick={() => setPage(page - 1)}>{t('flashcards.deck.previousCards')}</button>
      <span>{t('flashcards.deck.pageOf', { page: page + 1, pages: Math.ceil(cards.length / 10) })}</span><button type="button" disabled={(page + 1) * 10 >= cards.length} onClick={() => setPage(page + 1)}>{t('flashcards.deck.nextCards')}</button></nav>}</>}
  </section>
}

export default function FlashcardsPage() {
  const { t } = useI18n()
  const [searchParams, setSearchParams] = useSearchParams()
  const search = searchParams.toString()
  const handledSearch = useRef<string | null>(null)
  const [repository, setRepository] = useState<FlashcardsRepository | null>(null)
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
    if (!repository) return
    const [entries, snapshot] = await Promise.all([repository.list(), repository.readPlanningSnapshot()])
    setImports(entries); setLearning(snapshot.states); setLoaded(true)
  }
  useEffect(() => {
    let active = true
    const bind = () => {
      void openFlashcardsRepository().then((next) => {
        if (!active) return
        setLoaded(false)
        setRepository(next)
      }).catch(cause => { if (active) setError(message(cause)) })
    }
    bind()
    window.addEventListener(SESSION_CHANGED_EVENT, bind)
    return () => {
      active = false
      window.removeEventListener(SESSION_CHANGED_EVENT, bind)
    }
  }, [])
  useEffect(() => { void load().catch(cause => setError(message(cause))) }, [repository])
  useEffect(() => {
    const refresh = () => { void load().catch(cause => setError(message(cause))) }
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [repository])
  useEffect(() => {
    handledSearch.current = null
  }, [repository])
  useEffect(() => {
    if (!repository) return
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
      if (!found) throw new Error(t('flashcards.page.deckUnavailableChoose'))
      const archive = await repository.readCurrent(selected.importId)
      if (!archive) throw new Error(t('flashcards.page.backupUnavailable'))
      if (current !== selectionGeneration.current) return
      const state = selected.action ? await enterStudy(repository, found, selected.action) : found
      if (current !== selectionGeneration.current) return
      setSelection({ archive, deckId: selected.deckId, state })
      setView(selected.action && state.visit ? 'learn' : 'deck')
      if (selected.action && !state.visit) setNotice(t('flashcards.page.noLearnableOrResume'))
    })().catch(cause => { if (current === selectionGeneration.current) setError(message(cause)) })
      .finally(() => { if (current === selectionGeneration.current) setBusy(false) })
  }, [repository, search, setSearchParams, t])
  async function select(file: File | undefined) {
    if (!repository) return
    const current = ++generation.current
    setCandidate(null); setConfirmed(false); setError(''); setNotice('')
    if (!file) return
    setBusy(true)
    try {
      if (file.size > MAX_BACKUP_BYTES) throw new Error(t('flashcards.page.fileTooLarge'))
      const next = await repository.prepare(file.name, await file.text())
      if (current === generation.current) setCandidate(next)
    } catch (cause) { if (current === generation.current) setError(message(cause)) }
    finally { if (current === generation.current) setBusy(false) }
  }
  async function commit() {
    if (!repository || !candidate || !confirmed || candidate.check.kind !== 'new' || importLock.current) return
    importLock.current = true; setBusy(true); setError(''); setNotice('')
    try {
      const result = await repository.importBackup(candidate.preview, candidate.preview.fingerprint)
      setCandidate(null); setConfirmed(false)
      setNotice(result === 'imported' ? t('flashcards.page.imported') : t('flashcards.page.alreadyPresent'))
      try { await load() } catch (cause) { setError(t('flashcards.page.importLoadedFailed', { detail: message(cause) })) }
    } catch (cause) { setError(message(cause)); setConfirmed(false) }
    finally { importLock.current = false; setBusy(false) }
  }
  async function open(importId: string, deckId: number) {
    if (!repository) return
    setBusy(false)
    const params = new URLSearchParams({ import: importId, deck: String(deckId) })
    handledSearch.current = params.toString(); setSearchParams(params)
    const current = ++selectionGeneration.current
    setError(''); setSelection(null)
    try {
      const [archive, snapshot] = await Promise.all([repository.readCurrent(importId), repository.readPlanningSnapshot()])
      if (!archive) throw new Error(t('flashcards.page.importMissing'))
      const state = snapshot.states.find(row => row.importId === importId && row.deckId === deckId && !row.deleted)
      if (!state) throw new Error(t('flashcards.page.deckUnavailable'))
      if (current === selectionGeneration.current) { setSelection({ archive, deckId, state }); setView('deck') }
    } catch (cause) { if (current === selectionGeneration.current) setError(message(cause)) }
  }
  async function startLearning(scope: StudyScope) {
    if (!repository || !selection || studyLock.current) return
    const current = selectionGeneration.current
    studyLock.current = true; setBusy(true); setError('')
    try {
      const state = await enterStudy(repository, selection.state, scope)
      if (current !== selectionGeneration.current) return
      if (!state.visit) { setNotice(t('flashcards.page.noLearnable')); return }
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
  if (selection && view !== 'deck' && repository) return <div className="cards-shell"><SiteHeader /><main className="cards-page">
    <Link to="/timetable">{t('flashcards.page.backToToday')}</Link>{error && <p role="alert">{error}</p>}
    {view === 'learn' ? <LearningSession initial={selection.state} backup={selection.archive.backup} repository={repository} onExit={exitLearning} />
      : view === 'history' ? <HistoryPanel state={selection.state} backup={selection.archive.backup} repository={repository} onExit={exitLearning} />
      : view === 'exam' ? <ExamPanel state={selection.state} backup={selection.archive.backup} repository={repository} onExit={exitLearning} />
      : <><button type="button" onClick={() => setView('deck')}>{t('flashcards.page.backToDecks')}</button><DeckDetails key={`${selection.archive.fingerprint}:${selection.deckId}`} {...selection} repository={repository} showCards busy={busy} onLearn={scope => { void startLearning(scope) }} onBrowse={() => setView('cards')} onChanged={exitLearning} onHistory={() => setView('history')} onExam={() => setView('exam')} /></>}
  </main><SiteFooter compact /></div>
  return <div className="cards-shell"><SiteHeader /><main className="cards-page">
    <header><p>{t('flashcards.page.kicker')}</p><h1>{t('flashcards.page.title')}</h1><p>{t('flashcards.page.lede')}</p></header>
    <Link to="/timetable">{t('flashcards.page.backToToday')}</Link>
    <AccountImportBanner onImported={() => { void load().catch(cause => setError(message(cause))) }} />
    <aside className="cards-warning"><strong>{t('flashcards.page.localTitle')}</strong><p>{t('flashcards.page.localBody')}</p></aside>
    <button type="button" disabled={!repository} onClick={() => setCreating(!creating)}>{t('flashcards.page.createDeck')}</button>
    <button type="button" disabled={!repository} onClick={() => { if (!repository) return; void repository.exportWorkspace().then(source => {
      const url = URL.createObjectURL(new Blob([source], { type: 'application/json' })), link = document.createElement('a'); link.href = url; link.download = 'focus-karteikarten-gesamtsicherung.json'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
    }).catch(cause => setError(message(cause))) }}>{t('flashcards.page.downloadWorkspace')}</button>
    <button type="button" disabled={!repository} onClick={() => { if (!repository) return; void repository.exportMobileAll().then(source => {
      const url = URL.createObjectURL(new Blob([source], {type:'application/json'})), link=document.createElement('a'); link.href=url; link.download='lernkarten-backup-alle-stapel.json'; link.click(); setTimeout(()=>URL.revokeObjectURL(url),1000)
    }).catch(cause=>setError(message(cause))) }}>{t('flashcards.page.downloadMobileAll')}</button>
    {creating && <form className="cards-form" onSubmit={event => { event.preventDefault(); if (busy) return; setBusy(true); setError('')
      if (!repository) return
      void repository.createDeck(newName, newCategory).then(async created => { setCreating(false); setNewName(''); await load(); await open(created.importId, created.deckId) }).catch(cause => setError(message(cause))).finally(() => setBusy(false))
    }}><Field label={t('flashcards.page.deckName')}><input required maxLength={500} value={newName} onChange={e => setNewName(e.target.value)} /></Field><Field label={t('flashcards.page.category')}><select value={newCategory} onChange={e => setNewCategory(e.target.value as 'sprache'|'universitaet')}><option value="universitaet">{t('flashcards.page.university')}</option><option value="sprache">{t('flashcards.page.language')}</option></select></Field><button disabled={busy}>{t('flashcards.page.createDeckSubmit')}</button></form>}
    {error && <p role="alert" className="cards-error">{error}</p>}<p role="status">{notice}</p>
    <details className="cards-import-panel" open={!imports.length}><summary>{t('flashcards.page.importBackup')}</summary><section aria-label={t('flashcards.page.importBackup')}>
      <label className="cards-file">{t('flashcards.page.chooseJson')}
        <input type="file" accept=".json,application/json" disabled={busy || !loaded} onChange={event => { void select(event.target.files?.[0]); event.target.value = '' }} />
      </label>
      {busy && <p role="status">{t('flashcards.page.processingBackup')}</p>}
      {candidate && <><PreviewContent {...candidate} />
        {candidate.check.kind === 'new' && <><label className="cards-confirm"><input type="checkbox" checked={confirmed} disabled={busy} onChange={event => setConfirmed(event.target.checked)} />{t('flashcards.page.confirmImport')}</label>
          <button type="button" disabled={!confirmed || busy} onClick={() => { void commit() }}>{t('flashcards.page.importNow')}</button></>}
        <button type="button" disabled={busy} onClick={() => { setCandidate(null); setConfirmed(false) }}>{t('flashcards.page.closePreview')}</button></>}
      <p className="cards-muted">{t('flashcards.page.importNote')}</p>
    </section></details>
    {repository && <WorkspaceTransfer repository={repository} onImported={() => { void load().catch(cause => setError(message(cause))) }} />}
    <section aria-labelledby="cards-decks"><h2 id="cards-decks">{t('flashcards.page.yourDecks')}</h2>
      <button type="button" disabled={busy} onClick={() => { setError(''); void load().catch(cause => setError(message(cause))) }}>{t('flashcards.page.reloadOverview')}</button>
      {!loaded && !error && <p>{t('flashcards.page.loadingDecks')}</p>}
      {loaded && !imports.some(row => row.decks.length) && <p>{t('flashcards.page.noDecks')}</p>}
      <div className="cards-grid">{imports.flatMap(entry => entry.decks.map(deck => {
        const state = learning.find(row => row.importId === entry.id && row.deckId === deck.id)
        if (state?.deleted) return null
        const stats = state ? learningStats(state, now) : null
        return <button type="button" className="cards-deck" key={`${entry.id}:${deck.id}`}
        aria-pressed={selection?.archive.fingerprint === entry.id && selection.deckId === deck.id} onClick={() => { void open(entry.id, deck.id) }}>
        <strong>{state ? activeDeck(state).name : deck.name}</strong><span>{t('flashcards.page.deckCardsReviewed', { cards: stats?.cardCount ?? deck.cardCount, reviewed: state ? new Set([...state.base.reviews, ...state.reviews].filter(row => activeCards(state).some(card => card.id === row.cardId)).map(row => row.cardId)).size : deck.reviewedCount })}</span>
        <span>{t('flashcards.page.deckReviewsSessions', { reviews: stats?.reviewCount ?? deck.reviewCount, sessions: stats?.sessionCount ?? deck.sessionCount })}</span>
        {stats && <span>{t('flashcards.page.deckDueSummary', { newTotal: stats.newTotal, newAvailable: stats.newAvailable, dueToday: stats.dueToday, dueNow: stats.dueNow })}</span>}
        {state?.visit && <span>{t('flashcards.page.sessionResumable')}</span>}
      </button>}))}</div>
    </section>
    {!!learning.filter(state => state.deleted).length && <details><summary>{t('flashcards.page.restoreRemoved')}</summary>{learning.filter(state => state.deleted).map(state => <button key={`${state.importId}:${state.deckId}`} type="button" onClick={() => { if (!repository) return; void repository.catalogCommand(state.importId, state.deckId, { kind: 'restore-deck', expectedRevision: state.revision, actionId: crypto.randomUUID() }).then(() => load()).catch(cause => setError(message(cause))) }}>{t('flashcards.page.restoreDeck', { name: activeDeck(state).name })}</button>)}</details>}
    <details><summary>{t('flashcards.page.examPriorities')}</summary>{examPriorities(learning, now).map(priority => <details key={priority.deckId}><summary>{t('flashcards.page.examPrioritySummary', { rank: priority.rank, score: priority.score, summary: priority.summary })}</summary>{priority.factors.map(factor => <p key={factor.key}>{t('flashcards.page.examPriorityFactor', { label: factor.label, weight: Math.round(factor.weight * 100), detail: factor.detail })}</p>)}</details>)}</details>
    {selection && repository && !selection.state.deleted && <DeckDetails key={`${selection.archive.fingerprint}:${selection.deckId}`} {...selection} repository={repository} busy={busy} onLearn={scope => { void startLearning(scope) }} onBrowse={() => setView('cards')} onChanged={exitLearning} onHistory={() => setView('history')} onExam={() => setView('exam')} />}
  </main><SiteFooter compact /></div>
}
