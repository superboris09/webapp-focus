import type { LearningDeck } from './learning'
import { liveSchedules } from './learning'
import type { MobileBackup } from './preview'
import { buildLearningPlan, rankExamPriorities } from './mobile/port/planning/plan'
import { currentRetrievability } from './mobile/learning/scheduler'
import { buildStudyHistory } from './mobile/port/study/history'
import { buildDuplicateReport } from './mobile/port/import/duplicate-report'

export const activeDeck = (state: LearningDeck) => state.deckEdit ?? state.base.deck
export const activeSettings = (state: LearningDeck) => state.settings ?? state.base.settings
export function activeCards(state: LearningDeck) {
  const edits = new Map((state.cardEdits ?? []).map(card => [card.id, card]))
  const removed = new Set(state.deletedCardIds ?? [])
  return [...state.base.cards, ...(state.addedCards ?? [])].filter(card => !removed.has(card.id)).map(card => edits.get(card.id) ?? card)
}
export function learningPlan(state: LearningDeck, now: number) {
  const schedules = new Map(liveSchedules(state).map(row => [row.cardId, row]))
  const counts = new Map<number, number>()
  for (const review of [...state.base.reviews, ...state.reviews]) counts.set(review.cardId, (counts.get(review.cardId) ?? 0) + 1)
  return buildLearningPlan({ now: new Date(now), settings: activeSettings(state), cards: activeCards(state).map(card => {
    const schedule = schedules.get(card.id)!
    return { state: schedule.state, dueAt: schedule.dueAt, introducedAt: schedule.introducedAt,
      reviewCount: counts.get(card.id) ?? 0, retrievability: currentRetrievability(schedule, new Date(now)) }
  }) })
}
export function examPriorities(states: LearningDeck[], now: number) {
  return rankExamPriorities(states.filter(state => !state.deleted).map(state => ({ deckId: state.deckId,
    name: activeDeck(state).name, settings: activeSettings(state), plan: learningPlan(state, now) })), new Date(now))
}
export function studyHistory(state: LearningDeck) {
  const ids = new Set(activeCards(state).map(card => card.id))
  return buildStudyHistory({ sessions: [...state.base.sessions, ...state.sessions].map(session => ({ ...session, cardIds: session.cardIds.filter(id => ids.has(id)) })),
    reviews: [...state.base.reviews, ...state.reviews].filter(review => ids.has(review.cardId)).map(review => ({ ...review, sessionId: review.studySessionId ?? null })) })
}
export function duplicateReport(state: LearningDeck, backup: MobileBackup) {
  const schedules = new Map(liveSchedules(state).map(row => [row.cardId, row]))
  return buildDuplicateReport(activeCards(state).map(card => ({ ...card, images: backup.cardMedia.filter(link => link.cardId === card.id).map(link => {
    const file = backup.media.find(file => file.id === link.mediaId)!
    return { side: link.side, name: file.originalName, fingerprint: file.storageName }
  }), reviewCount: [...state.base.reviews, ...state.reviews].filter(review => review.cardId === card.id).length,
    state: schedules.get(card.id)!.state, dueAt: schedules.get(card.id)!.dueAt, reps: schedules.get(card.id)!.reps })), activeDeck(state).category)
}
