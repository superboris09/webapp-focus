import type { LearningDeck } from './learning'
import { activeCards, activeDeck, learningPlan } from './catalog'
import type { ModuleLink } from './repository'

/** Read-only boundary for future Focus consumers. No guessed duration or automatic booking. */
export function flashcardsIntegration(state: LearningDeck, module: ModuleLink | undefined, now: number) {
  return {
    source: { kind: 'flashcards' as const, importId: state.importId, deckId: state.deckId },
    moduleId: module?.moduleId ?? null, title: activeDeck(state).name, cardCount: activeCards(state).length,
    plan: learningPlan(state, now),
    activities: [...state.base.sessions, ...state.sessions].map(session => ({
      sourceKey: `flashcards:${state.importId}:session:${session.id}`, startedAt: session.startedAt,
      uniqueCards: session.cardIds.length, durationMinutes: null, automaticTimeBooking: false as const,
    })),
  }
}
