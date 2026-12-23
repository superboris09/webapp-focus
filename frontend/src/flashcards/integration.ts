import type { LearningDeck } from './learning'
import { activeCards, activeDeck, learningPlan } from './catalog'
import type { ModuleLink } from './repository'
import { learningStats } from './learning'
import { localeFor } from '../i18n/language'

export function planningDecks(snapshot: { states: LearningDeck[]; links: ModuleLink[] }, now: number) {
  return snapshot.states.filter(state => !state.deleted).map(state => {
    const stats = learningStats(state, now)
    return {
      importId: state.importId, deckId: state.deckId, title: activeDeck(state).name,
      moduleId: snapshot.links.find(link => link.importId === state.importId && link.deckId === state.deckId)?.moduleId ?? null,
      ...stats, laterToday: Math.max(0, stats.dueToday - stats.dueNow),
      introducedCount: stats.cardCount - stats.newTotal, resumable: !!state.visit,
    }
  }).sort((a, b) => Number(b.resumable) - Number(a.resumable) || b.dueNow - a.dueNow || a.title.localeCompare(b.title, localeFor()))
}
export type PlanningDeck = ReturnType<typeof planningDecks>[number]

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
