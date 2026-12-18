import { Link } from 'react-router-dom'
import { useModules } from '../modules/useModules'
import type { PlanningDeck } from './integration'
import { deckHref } from './navigation'
import { useFlashcardPlanning } from './useFlashcardPlanning'
import './planning.css'

export function PlanningDeckList({ decks, compact = false }: { decks: PlanningDeck[]; compact?: boolean }) {
  const { modules, hasLoaded, error } = useModules()
  return <ul className="planning-cards-list">{decks.map(deck => <li key={`${deck.importId}:${deck.deckId}`}>
    <div><strong><Link to={deckHref(deck)}>{deck.title}</Link></strong>
      {!compact && <p className="planning-cards-meta">{!deck.moduleId ? 'Ohne Modulzuordnung' : !hasLoaded || error ? 'Modul derzeit nicht verfügbar' : modules.find(module => module.id === deck.moduleId)?.name ?? 'Nicht mehr verfügbares Modul'}</p>}
      <p>{deck.dueNow} jetzt fällig{!compact && <> · {deck.laterToday} heute später fällig</>} · {deck.newAvailable} neue Karten heute verfügbar</p>
      {!compact && <p className="planning-cards-meta">{deck.introducedCount} von {deck.cardCount} Karten eingeführt · {deck.reviewCount} Bewertungen</p>}
    </div>
    <div className="planning-cards-actions">{deck.resumable ? <Link className="module-button" to={deckHref(deck, 'resume')}>Sitzung fortsetzen</Link> : <>
      {deck.dueNow > 0 && <Link className="module-button" to={deckHref(deck, 'review')}>Jetzt wiederholen</Link>}
      {deck.newAvailable > 0 && (!compact || !deck.dueNow) && <Link className="module-button" to={deckHref(deck, 'new')}>Neue Karten lernen</Link>}
      {!deck.dueNow && !deck.newAvailable && <Link to={deckHref(deck)}>Stapel ansehen</Link>}
    </>}</div>
  </li>)}</ul>
}

export default function PlanningFlashcards({ moduleId, timeZone }: { moduleId?: string; timeZone?: string }) {
  const { decks, loaded, error, reload } = useFlashcardPlanning()
  const selected = moduleId === undefined ? decks : decks.filter(deck => deck.moduleId === moduleId)
  if (moduleId !== undefined && loaded && !error && !selected.length) return null
  const differentZone = timeZone && timeZone !== Intl.DateTimeFormat().resolvedOptions().timeZone
  return <section className="planning-cards" aria-label={moduleId === undefined ? 'Karteikarten' : 'Passende Karteikarten'}>
    <h3>{moduleId === undefined ? 'Karteikarten' : 'Passende Karteikarten'}</h3>
    {!loaded && <p role="status">Karteikarten werden geladen …</p>}
    {error ? <p role="alert">{error} <button type="button" onClick={reload}>Erneut laden</button></p>
      : loaded && !selected.length ? <p>Noch keine Stapel vorhanden. <Link to="/flashcards">Karteikarten öffnen</Link></p> : <PlanningDeckList decks={selected} compact={moduleId !== undefined} />}
    {selected.length > 0 && moduleId === undefined && <p className="planning-cards-meta">Dein Lernstand wird nach dem Lernen aktualisiert. Lernzeit erfasst du wie bisher über die Lernrückmeldung.</p>}
    {differentZone && selected.length > 0 && <p className="planning-cards-meta">Für Karteikarten gilt der Tag in deiner Gerätezeitzone. Dein Kalender verwendet {timeZone}.</p>}
  </section>
}
