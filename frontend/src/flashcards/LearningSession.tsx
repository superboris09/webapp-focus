import { useEffect, useRef, useState } from 'react'
import CardContent from './CardContent'
import { learningStats, studyPlan, type LearningDeck, type StudyCommand } from './learning'
import type { FlashcardsRepository } from './repository'
import type { MobileBackup } from './preview'
import type { ReviewRating } from './mobile/learning/reviews'
import { activeCards, activeDeck } from './catalog'
import { canUseVocabularyMode, gradeAnswer, VOCAB_GRADE_LABEL } from './mobile/port/vocab/answer'
import { introductionCopy } from './mobile/learning/session'
import { Practice } from './PracticeExam'

const labels = ['Nochmals', 'Schwer', 'Gut', 'Einfach'] as const
const when = (time: number) => new Date(time).toLocaleString('de-DE')

export function useStudyClock() {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const update = () => setNow(Date.now())
    const timer = window.setInterval(update, 15000)
    window.addEventListener('focus', update)
    document.addEventListener('visibilitychange', update)
    return () => { clearInterval(timer); window.removeEventListener('focus', update); document.removeEventListener('visibilitychange', update) }
  }, [])
  return now
}

export default function LearningSession({ initial, backup, repository, onExit }: {
  initial: LearningDeck; backup: MobileBackup; repository: FlashcardsRepository; onExit: () => void
}) {
  const [state, setState] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [draft, setDraft] = useState(initial.visit?.answer ?? '')
  const [practicing, setPracticing] = useState(false)
  const lock = useRef(false)
  const current = useRef(state)
  current.current = state
  const now = useStudyClock()
  const plan = studyPlan(state, now), stats = learningStats(state, now), visit = state.visit
  const card = activeCards(state).find(row => row.id === visit?.currentCardId)
  const category = activeDeck(state).category
  const vocabulary = !!card && canUseVocabularyMode(category, { ...card, images: backup.cardMedia.filter(link => link.cardId === card.id) })
  const check = vocabulary && card && visit?.phase === 'revealed' ? gradeAnswer(visit.answer ?? '', card.back) : null
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { heading.current?.focus() }, [visit?.currentCardId])
  useEffect(() => { setDraft(visit?.answer ?? '') }, [visit?.id, visit?.currentCardId, visit?.phase])

  async function send(command: StudyCommand, exit = false) {
    if (lock.current) return
    lock.current = true; setBusy(true); setError('')
    try {
      const saved = await repository.studyCommand(state.importId, state.deckId, command)
      current.current = saved; setState(saved)
      if (exit) onExit()
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Speichern nicht möglich. Die aktuelle Karte bleibt erhalten.') }
    finally { lock.current = false; setBusy(false) }
  }
  async function reload() {
    if (lock.current) return
    lock.current = true; setBusy(true); setError('')
    try { const latest = await repository.readLearning(state.importId, state.deckId); current.current = latest; setState(latest) }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Laden nicht möglich.') }
    finally { lock.current = false; setBusy(false) }
  }
  useEffect(() => {
    if (!visit || visit.phase !== 'question' || draft === (visit.answer ?? '') || busy) return
    const timer = setTimeout(() => { const latest = current.current
      if (latest.visit?.currentCardId === visit.currentCardId) void send({ kind: 'answer', expectedRevision: latest.revision, visitId: latest.visit!.id, answer: draft })
    }, 500)
    return () => clearTimeout(timer)
  }, [draft, visit?.id, visit?.currentCardId, visit?.phase, state.revision, busy])
  useEffect(() => {
    const refresh = () => {
      const latest = current.current
      if (document.visibilityState === 'hidden' || lock.current || !latest.visit) return
      void reload()
    }
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => { window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh) }
    // The effect uses current for every event; it must not restart on each grade.
  }, [repository, state.importId, state.deckId])
  useEffect(() => {
    if (!visit || visit.status !== 'active' || visit.currentCardId !== null || plan.mode === 'done' || error) return
    const nextAt = plan.mode === 'study' ? Date.now() : plan.nextActionableDueAt
    if (nextAt === null) return
    const timer = window.setTimeout(() => {
      const latest = current.current
      if (latest.visit) void send({ kind: 'refresh', expectedRevision: latest.revision, visitId: latest.visit.id })
    }, Math.max(50, nextAt - Date.now() + 50))
    return () => clearTimeout(timer)
  }, [visit?.id, visit?.status, visit?.currentCardId, state.revision, plan.mode, plan.nextActionableDueAt, error])

  function rate(rating: ReviewRating) {
    if (!visit || !card) return
    void send({ kind: 'rate', expectedRevision: state.revision, visitId: visit.id, cardId: card.id, rating,
      actionId: `${visit.id}:${state.revision}:${card.id}` })
  }
  const localReviews = visit?.sessionId === null ? [] : state.reviews.filter(row => row.studySessionId === visit?.sessionId)
  if (practicing) return <Practice state={state} backup={backup} ids={visit?.seenIds ?? []} onExit={() => setPracticing(false)} />
  return <section className="cards-learning" aria-label="Lernmodus" aria-busy={busy}>
    <header><p>Lernmodus · {visit?.scope === 'new' ? 'Neue Karten' : visit?.scope === 'review' ? 'Wiederholungen' : 'Wiederholungen und neue Karten'}</p>
      <h1>{activeDeck(state).name}</h1>
      <p>{localReviews.length} Bewertungen in dieser Sitzung · {visit?.seenIds.length ?? 0} unterschiedliche Karten</p></header>
    {error && <div role="alert" className="cards-error"><p>{error}</p><button type="button" disabled={busy} onClick={() => { void reload() }}>Aktuellen Stand laden</button></div>}
    {visit?.status === 'paused' ? <div><h2>Sitzung unterbrochen</h2><p>Die aktuelle Karte und dein Lernfortschritt sind gespeichert.</p>
      <button type="button" disabled={busy} onClick={() => { void send({ kind: 'resume', expectedRevision: state.revision, visitId: visit.id }) }}>Sitzung fortsetzen</button></div>
      : visit && card ? <article className="cards-learning-card" key={card.id}>
        <h2 ref={heading} tabIndex={-1}>{card.topic || 'Deine Karte'}</h2>
        <p className="cards-muted">{state.base.schedules.find(row => row.cardId === card.id)?.state === 0 && !state.updates.some(row => row.cardId === card.id) ? 'Neue Karte' : 'Wiederholung'}</p>
        <div aria-label="Vorderseite"><CardContent html={card.front} backup={backup} cardId={card.id} side="front" /></div>
        {visit.phase === 'introduce' ? <><div aria-label="Rückseite"><CardContent html={card.back} backup={backup} cardId={card.id} side="back" /></div>
          <p>{introductionCopy(vocabulary ? 'vocabulary' : category === 'universitaet' ? 'understanding' : 'plain')}</p><button className="cards-primary" type="button" disabled={busy} onClick={() => { void send({ kind: 'recall', expectedRevision: state.revision, visitId: visit.id }) }}>Jetzt selbst abfragen</button></>
          : visit.phase === 'question' ? <>
          {(vocabulary || category === 'universitaet') && <label className="cards-file">{vocabulary ? 'Deine Übersetzung' : 'Deine Antwort (optional)'}<textarea maxLength={10000} rows={4} value={draft} onChange={event => setDraft(event.target.value)} /></label>}
          <button className="cards-primary" type="button" disabled={busy || vocabulary && !draft.trim()} onClick={() => { void send({ kind: 'reveal', expectedRevision: state.revision, visitId: visit.id, answer: draft }) }}>{vocabulary ? 'Antwort prüfen' : 'Antwort anzeigen'}</button></>
          : <><div className="cards-answer" aria-label="Rückseite"><h3>Antwort</h3><CardContent html={card.back} backup={backup} cardId={card.id} side="back" /></div>
            {check?.status === 'graded' && <p role="status">{VOCAB_GRADE_LABEL[check.grade]}</p>}{visit.answer && <p>Deine Antwort: {visit.answer}</p>}
            <div className="cards-ratings" aria-label="Antwort bewerten">{labels.map((label, index) => <button type="button" key={label} disabled={busy} onClick={() => rate((index + 1) as ReviewRating)}>{label}</button>)}</div></>}
      </article> : visit && plan.mode === 'waiting' ? <div role="status"><h2>Kurze Lernpause</h2>
        <p>Die nächste Wiederholung ist am {when(plan.nextActionableDueAt!)} fällig. Sie erscheint dann automatisch. Dein gespeicherter Termin bleibt erhalten.</p></div>
        : <div role="status"><h2>{visit ? 'Für jetzt fertig' : 'Sitzung beendet'}</h2>
          <p>Aktuell gibt es für diese Sitzung keine weiteren Karten.</p>
          {plan.nextScheduledDueAt !== null && <p>Nächste gespeicherte Wiederholung: {when(plan.nextScheduledDueAt)}.</p>}
          {stats.newTotal > 0 && stats.newAvailable === 0 && <p>Das Tageslimit für neue Karten ist erreicht oder auf 0 gesetzt. Wiederholungen bleiben davon unabhängig.</p>}</div>}
    {plan.repeatsPaused && <p className="cards-warning">Einzelne Karten wurden in dieser Sitzung schon dreimal mit Nochmals oder Schwer bewertet. Sie werden für diese Sitzung pausiert; ihre FSRS-Termine bleiben erhalten.</p>}
    <p className="cards-muted">Heute {stats.introducedToday} neue Karten eingeführt · Tageslimit {stats.limit}. Jede Bewertung wird sofort vollständig gespeichert.</p>
    <p role="status">{busy ? 'Wird gespeichert …' : ''}</p>
    <nav className="cards-session-actions" aria-label="Lernsitzung">
      {!!visit?.seenIds.length && <button type="button" disabled={busy} onClick={() => setPracticing(true)}>Nochmals üben ohne Bewertung</button>}
      {visit && <><button type="button" disabled={busy} onClick={() => { void send({ kind: 'pause', expectedRevision: state.revision, visitId: visit.id, answer: draft }, true) }}>Unterbrechen und zurück</button>
        <button type="button" disabled={busy} onClick={() => { void send({ kind: 'finish', expectedRevision: state.revision, visitId: visit.id }, true) }}>Sitzung beenden</button></>}
      {!visit && <button type="button" onClick={onExit}>Zur Stapelübersicht</button>}
    </nav>
  </section>
}
