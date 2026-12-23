import { Link } from 'react-router-dom'
import { useModules } from '../modules/useModules'
import type { PlanningDeck } from './integration'
import { deckHref } from './navigation'
import { useFlashcardPlanning } from './useFlashcardPlanning'
import { useI18n } from '../i18n'
import './planning.css'

export function PlanningDeckList({ decks, compact = false }: { decks: PlanningDeck[]; compact?: boolean }) {
  const { t } = useI18n()
  const { modules, hasLoaded, error } = useModules()
  return <ul className="planning-cards-list">{decks.map(deck => <li key={`${deck.importId}:${deck.deckId}`}>
    <div><strong><Link to={deckHref(deck)}>{deck.title}</Link></strong>
      {!compact && <p className="planning-cards-meta">{!deck.moduleId ? t('flashcards.planning.unlinked') : !hasLoaded || error ? t('flashcards.planning.moduleUnavailable') : modules.find(module => module.id === deck.moduleId)?.name ?? t('flashcards.planning.missingModule')}</p>}
      <p>{t('flashcards.planning.dueNow', { count: deck.dueNow })}{!compact && <> · {t('flashcards.planning.laterToday', { count: deck.laterToday })}</>} · {t('flashcards.planning.newAvailable', { count: deck.newAvailable })}</p>
      {!compact && <p className="planning-cards-meta">{t('flashcards.planning.introduced', { introduced: deck.introducedCount, total: deck.cardCount, reviews: deck.reviewCount })}</p>}
    </div>
    <div className="planning-cards-actions">{deck.resumable ? <Link className="module-button" to={deckHref(deck, 'resume')}>{t('flashcards.planning.resume')}</Link> : <>
      {deck.dueNow > 0 && <Link className="module-button" to={deckHref(deck, 'review')}>{t('flashcards.planning.reviewNow')}</Link>}
      {deck.newAvailable > 0 && (!compact || !deck.dueNow) && <Link className="module-button" to={deckHref(deck, 'new')}>{t('flashcards.planning.learnNew')}</Link>}
      {!deck.dueNow && !deck.newAvailable && <Link to={deckHref(deck)}>{t('flashcards.planning.viewDeck')}</Link>}
    </>}</div>
  </li>)}</ul>
}

export default function PlanningFlashcards({ moduleId, timeZone }: { moduleId?: string; timeZone?: string }) {
  const { t } = useI18n()
  const { decks, loaded, error, reload } = useFlashcardPlanning()
  const selected = moduleId === undefined ? decks : decks.filter(deck => deck.moduleId === moduleId)
  if (moduleId !== undefined && loaded && !error && !selected.length) return null
  const differentZone = timeZone && timeZone !== Intl.DateTimeFormat().resolvedOptions().timeZone
  return <section className="planning-cards" aria-label={moduleId === undefined ? t('flashcards.planning.region') : t('flashcards.planning.matching')}>
    <h3>{moduleId === undefined ? t('flashcards.planning.title') : t('flashcards.planning.matching')}</h3>
    {!loaded && <p role="status">{t('flashcards.planning.loading')}</p>}
    {error ? <p role="alert">{error} <button type="button" onClick={reload}>{t('flashcards.planning.reload')}</button></p>
      : loaded && !selected.length ? <p>{t('flashcards.planning.empty')} <Link to="/flashcards">{t('flashcards.planning.open')}</Link></p> : <PlanningDeckList decks={selected} compact={moduleId !== undefined} />}
    {selected.length > 0 && moduleId === undefined && <p className="planning-cards-meta">{t('flashcards.planning.updatedAfterStudy')}</p>}
    {differentZone && selected.length > 0 && <p className="planning-cards-meta">{t('flashcards.planning.otherZone', { timeZone })}</p>}
  </section>
}
