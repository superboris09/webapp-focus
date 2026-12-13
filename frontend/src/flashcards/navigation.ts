import type { FlashcardsRepository } from './repository'
import { learningStats, type LearningDeck } from './learning'
import type { StudyScope } from './mobile/learning/session'

export type StudyAction = StudyScope | 'resume'
export type DeckTarget = { importId: string; deckId: number; action: StudyAction | null }

export function deckTarget(search: string): DeckTarget | null {
  const params = new URLSearchParams(search)
  if (!['import', 'deck', 'study'].some(key => params.has(key))) return null
  if (['import', 'deck', 'study'].some(key => params.getAll(key).length > 1)) throw new Error('Der Stapellink ist ungültig. Bitte wähle den Stapel erneut aus.')
  const importId = params.get('import'), deck = params.get('deck'), action = params.get('study')
  if (!importId || importId.length > 200 || !deck || !/^[1-9]\d*$/.test(deck) || !Number.isSafeInteger(Number(deck))
    || action !== null && !['review', 'new', 'mixed', 'resume'].includes(action)) throw new Error('Der Stapellink ist ungültig. Bitte wähle den Stapel erneut aus.')
  return { importId, deckId: Number(deck), action: action as StudyAction | null }
}

export function deckHref(deck: { importId: string; deckId: number }, action: StudyAction | null = null) {
  const params = new URLSearchParams({ import: deck.importId, deck: String(deck.deckId) })
  if (action) params.set('study', action)
  return `/flashcards?${params}`
}

/** Existing study commands remain the sole write path. An empty/stale resume never starts a visit. */
export async function enterStudy(repository: FlashcardsRepository, state: LearningDeck, action: StudyAction) {
  const latest = await repository.readLearning(state.importId, state.deckId)
  if (latest.deleted) throw new Error('Dieser Stapel wurde entfernt. Bitte wähle einen verfügbaren Stapel.')
  const stats = learningStats(latest, Date.now())
  if (!latest.visit && (action === 'resume' || action === 'review' && !stats.dueNow || action === 'new' && !stats.newAvailable
    || action === 'mixed' && !stats.dueNow && !stats.newAvailable)) return latest
  try {
    return await repository.studyCommand(latest.importId, latest.deckId, latest.visit
      ? { kind: 'resume', expectedRevision: latest.revision, visitId: latest.visit.id }
      : { kind: 'start', expectedRevision: latest.revision, visitId: crypto.randomUUID(), scope: action as StudyScope, sourceFlow: true })
  } catch (cause) {
    // Another tab/click may have started the same deck after our read. Never create a second visit.
    const current = await repository.readLearning(latest.importId, latest.deckId)
    if (!latest.visit && current.visit) return repository.studyCommand(current.importId, current.deckId,
      { kind: 'resume', expectedRevision: current.revision, visitId: current.visit.id })
    throw cause
  }
}
