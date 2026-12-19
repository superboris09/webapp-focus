import { useEffect, useRef, useState } from 'react'
import type { LearningDeck } from './learning'
import type { FlashcardsRepository } from './repository'
import type { MobileBackup } from './preview'
import { activeCards, activeDeck, studyHistory } from './catalog'
import { historyEntryTitle } from './mobile/port/study/history'
import { EXAM_COUNTS, EXAM_MINUTES, EXAM_GRADE_LABEL, selectExamQuestions, summarizeExam, formatExamClock, type ExamCount, type ExamGrade } from './mobile/port/exam/session'
import CardContent from './CardContent'
import { canUseVocabularyMode, gradeAnswer, VOCAB_GRADE_LABEL } from './mobile/port/vocab/answer'

type Props = { state: LearningDeck; backup: MobileBackup; repository: FlashcardsRepository; onExit: () => void }
export function Practice({ state, backup, ids, onExit }: Omit<Props, 'repository'> & { ids: number[] }) {
  const cards = ids.flatMap(id => activeCards(state).filter(card => card.id === id))
  const [index, setIndex] = useState(0), [revealed, setRevealed] = useState(false), [answer, setAnswer] = useState('')
  const card = cards[index]
  const vocab = card && canUseVocabularyMode(activeDeck(state).category, { ...card, images: backup.cardMedia.filter(link => link.cardId === card.id) })
  const check = card && vocab && revealed ? gradeAnswer(answer, card.back) : null
  return <section aria-label="Freiwillig üben"><h1>Üben ohne Bewertung</h1><p>Diese Übung schreibt keine Bewertung und ändert keinen FSRS-Termin, kein Tageslimit und keine Lernzeit.</p>
    {card ? <><p>Karte {index + 1} von {cards.length}</p><CardContent html={card.front} backup={backup} cardId={card.id} side="front" />
      {!revealed ? <><label className="cards-file">Deine Antwort {vocab ? '' : '(optional)'}<textarea value={answer} maxLength={10000} onChange={e => setAnswer(e.target.value)} /></label><button type="button" disabled={!!vocab && !answer.trim()} onClick={() => setRevealed(true)}>Antwort anzeigen</button></>
        : <><CardContent html={card.back} backup={backup} cardId={card.id} side="back" />{check?.status === 'graded' && <p role="status">{VOCAB_GRADE_LABEL[check.grade]}</p>}
          <button type="button" onClick={() => { setIndex(index + 1); setRevealed(false); setAnswer('') }}>Weiter üben</button></>}</>
      : <h2>Übung abgeschlossen</h2>}<button type="button" onClick={onExit}>Übung verlassen</button>
  </section>
}
export function HistoryPanel(props: Props) {
  const [ids, setIds] = useState<number[] | null>(null)
  const history = studyHistory(props.state)
  if (ids) return <Practice {...props} ids={ids} onExit={() => setIds(null)} />
  return <section><h1>Lerntage</h1><p>Freiwillig wiederholen, ohne Lernstände zu verändern.</p>{!history.length && <p>Noch keine Lerntage vorhanden.</p>}
    {history.map(entry => <button key={entry.dayStart} type="button" onClick={() => setIds(entry.cardIds)}>{historyEntryTitle(entry)} · {entry.cardIds.length} Karten</button>)}
    <button type="button" onClick={props.onExit}>Zur Stapelübersicht</button></section>
}

type ExamDraft = { phase: 'question' | 'review'; ids: number[]; index: number; responses: { text: string; grade: ExamGrade | null }[]; endsAt: number | null }
export function ExamPanel({ state, backup, repository, onExit }: Props) {
  const [count, setCount] = useState<ExamCount>(10), [minutes, setMinutes] = useState<number | null>(null)
  const [draft, setDraft] = useState<ExamDraft | null>(null), [loaded, setLoaded] = useState(false), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const [now, setNow] = useState(Date.now)
  const queue = useRef<Promise<unknown>>(Promise.resolve()), latest = useRef(draft), version = useRef(0); latest.current = draft
  const cards = activeCards(state), card = cards.find(card => card.id === draft?.ids[draft.index])
  useEffect(() => { let active = true
    void repository.readWorkspaceRecord<ExamDraft | null>(state.importId, state.deckId, 'exam').then(saved => { if (active) { version.current = saved.version; setDraft(saved.value ?? null); setLoaded(true) } }).catch(cause => setError(String(cause)))
    return () => { active = false }
  }, [repository, state.importId, state.deckId])
  function save(next: ExamDraft | null) {
    latest.current = next; setDraft(next); setBusy(true); setError('')
    const operation = queue.current.catch(() => undefined).then(async () => { version.current = await repository.saveWorkspace(state.importId, state.deckId, 'exam', next, version.current) })
    queue.current = operation
    void operation.catch(cause => setError(`Entwurf nicht gespeichert: ${String(cause)}`)).finally(() => { if (queue.current === operation) setBusy(false) })
  }
  useEffect(() => { if (draft?.phase !== 'question' || draft.endsAt === null) return
    const tick = () => setNow(Date.now()); const timer = setInterval(tick, 1000); window.addEventListener('focus', tick)
    return () => { clearInterval(timer); window.removeEventListener('focus', tick) }
  }, [draft?.phase, draft?.endsAt])
  useEffect(() => { const current = latest.current; if (current?.phase === 'question' && current.endsAt !== null && now >= current.endsAt) save({ ...current, phase: 'review', endsAt: null }) }, [now])
  const summary = summarizeExam(draft?.phase === 'review' ? draft.responses : [])
  return <section aria-label="Prüfungsmodus"><h1>Prüfungsmodus</h1><p>Keine FSRS-Bewertungen und keine Lernzeitbuchung. Musterlösungen erst nach Abschluss.</p>
    {error && <div role="alert" className="cards-error"><p>{error}</p><button type="button" disabled={busy} onClick={() => { void repository.readWorkspaceRecord<ExamDraft|null>(state.importId,state.deckId,'exam').then(saved => { version.current=saved.version; setDraft(saved.value??null); setError('') }) }}>Gespeicherten Entwurf laden</button></div>}
    {!draft && loaded && <><label className="cards-file">Fragenanzahl<select value={count} onChange={e => setCount(e.target.value === 'all' ? 'all' : Number(e.target.value) as ExamCount)}>{EXAM_COUNTS.map(n => <option key={n}>{n}</option>)}<option value="all">Alle</option></select></label>
      <label className="cards-file">Zeitlimit<select value={minutes ?? ''} onChange={e => setMinutes(e.target.value ? Number(e.target.value) : null)}><option value="">Keins</option>{EXAM_MINUTES.map(n => <option key={n} value={n}>{n} Minuten</option>)}</select></label>
      <button disabled={!cards.length || busy} type="button" onClick={() => { const questions = selectExamQuestions(cards, count); setNow(Date.now()); save({ phase: 'question', ids: questions.map(card => card.id), index: 0, responses: questions.map(() => ({ text: '', grade: null })), endsAt: minutes === null ? null : Date.now() + minutes * 60000 }) }}>Prüfung starten</button></>}
    {draft?.phase === 'question' && card && <><p>Frage {draft.index + 1} von {draft.ids.length}{draft.endsAt !== null ? ` · Restzeit ${formatExamClock(draft.endsAt - now)}` : ''}</p>
      <CardContent html={card.front} backup={backup} cardId={card.id} side="front" /><label className="cards-file">Prüfungsantwort<textarea maxLength={10000} rows={8} value={draft.responses[draft.index].text} onChange={e => save({ ...draft, responses: draft.responses.map((row,i) => i === draft.index ? { ...row, text: e.target.value } : row) })} /></label>
      <button disabled={busy || draft.index === 0} type="button" onClick={() => save({ ...draft, index: draft.index - 1 })}>Vorherige Frage</button><button disabled={busy || draft.index === draft.ids.length - 1} type="button" onClick={() => save({ ...draft, index: draft.index + 1 })}>Nächste Frage</button>
      <button disabled={busy} type="button" onClick={() => save({ ...draft, phase: 'review', endsAt: null })}>Prüfung abschließen</button></>}
    {draft?.phase === 'review' && <><h2>Prüfungsauswertung</h2><p>{summary.correct} richtig · {summary.partial} teilweise richtig · {summary.wrong} falsch · {summary.unanswered} unbeantwortet · {summary.ungraded} unbewertet</p>
      {draft.ids.map((id,i) => { const row = cards.find(card => card.id === id); return row && <details key={id}><summary>Frage {i + 1} · {draft.responses[i].grade ? EXAM_GRADE_LABEL[draft.responses[i].grade!] : 'Nicht bewertet'}</summary><CardContent html={row.front} backup={backup} cardId={id} side="front" /><p>Deine Antwort: {draft.responses[i].text || 'Nicht beantwortet'}</p><CardContent html={row.back} backup={backup} cardId={id} side="back" />
        <label className="cards-file">Selbstbewertung<select disabled={!draft.responses[i].text.trim()} value={draft.responses[i].grade ?? ''} onChange={e => save({ ...draft, responses: draft.responses.map((response,index) => index === i ? { ...response, grade: e.target.value ? e.target.value as ExamGrade : null } : response) })}><option value="">Nicht bewertet</option>{Object.entries(EXAM_GRADE_LABEL).map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select></label></details> })}
      <button disabled={busy} type="button" onClick={() => save(null)}>Neue Prüfung vorbereiten</button></>}
    <p role="status">{busy ? 'Entwurf wird gespeichert …' : ''}</p>
    {draft?.phase === 'question' && <button disabled={busy} type="button" onClick={() => {
      if (!window.confirm('Antworten dieser Prüfung verwerfen? Lernstände bleiben unverändert.')) return
      setBusy(true); void repository.saveWorkspace(state.importId,state.deckId,'exam',null,version.current).then(onExit).catch(cause => setError(String(cause))).finally(() => setBusy(false))
    }}>Prüfung abbrechen</button>}
    <button disabled={busy} type="button" onClick={onExit}>{draft?.phase === 'question' ? 'Prüfung unterbrechen' : 'Zur Stapelübersicht'}</button>
  </section>
}
