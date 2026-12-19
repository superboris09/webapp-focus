import type { MobileBackup } from './preview'
import type { BackupCard, BackupDeck, BackupReview, BackupStudySession } from './mobile/model'
import type { DeckSettings } from './mobile/settings'
import { localDayBounds } from './mobile/learning/day'
import { buildStudyQueue } from './mobile/learning/queue'
import { settleStudyRating } from './mobile/learning/follow-up'
import { nextSessionFocusIds, planScopedStudySession, rememberStudyRating, type StudyScope } from './mobile/learning/session'
import type { ReviewRating } from './mobile/learning/reviews'
import { activeCards, activeSettings } from './catalog'

export type StudySchedule = MobileBackup['schedules'][number]
export type LocalReview = BackupReview & { actionId: string; visitId: string }
export type StudyVisit = {
  id: string; startedAt: number; scope: StudyScope; sessionId: number | null
  status: 'active' | 'paused'; currentCardId: number | null; phase: 'introduce' | 'question' | 'revealed'
  sourceFlow?: boolean; answer?: string
  failures: [number, number][]; seenIds: number[]; focusIds: number[]
}
/** Small working copy: no embedded media. The complete original archive is immutable. */
export type LearningDeck = {
  importId: string; deckId: number; revision: number
  base: {
    deck: BackupDeck; settings: DeckSettings; cards: BackupCard[]; schedules: StudySchedule[]
    reviews: BackupReview[]; sessions: BackupStudySession[]; maxReviewId: number; maxSessionId: number
  }
  updates: StudySchedule[]; reviews: LocalReview[]; sessions: BackupStudySession[]; visit: StudyVisit | null
  settings?: DeckSettings; deckEdit?: BackupDeck; deleted?: boolean
  addedCards?: BackupCard[]; cardEdits?: BackupCard[]; deletedCardIds?: number[]
  addedSchedules?: StudySchedule[]; addedLinks?: MobileBackup['cardMedia']
  catalogActions?: string[]
}
export type LearningCounters = { importId: string; reviewId: number; sessionId: number; cardId?: number; mediaId?: number }
export type StudyCommand = { expectedRevision: number } & (
  | { kind: 'start'; visitId: string; scope: StudyScope; sourceFlow?: boolean }
  | { kind: 'recall' | 'answer'; visitId: string; answer?: string }
  | { kind: 'resume' | 'pause' | 'finish' | 'refresh' | 'reveal'; visitId: string; answer?: string }
  | { kind: 'rate'; visitId: string; actionId: string; cardId: number; rating: ReviewRating }
)

export function seedLearning(importId: string, backup: MobileBackup, deckId: number): LearningDeck {
  const deck = backup.decks.find(row => row.id === deckId)
  const settings = backup.settings.find(row => row.deckId === deckId)
  if (!deck || !settings) throw new Error('Der Stapel oder seine Einstellungen fehlen.')
  const cards = backup.cards.filter(row => row.deckId === deckId), ids = new Set(cards.map(row => row.id))
  return {
    importId, deckId, revision: 0,
    base: { deck, settings, cards, schedules: backup.schedules.filter(row => ids.has(row.cardId)),
      reviews: backup.reviews.filter(row => ids.has(row.cardId)), sessions: backup.studySessions.filter(row => row.deckId === deckId),
      maxReviewId: backup.reviews.reduce((max, row) => Math.max(max, row.id), 0),
      maxSessionId: backup.studySessions.reduce((max, row) => Math.max(max, row.id), 0) },
    updates: [], reviews: [], sessions: [], visit: null,
  }
}

export function liveSchedules(state: LearningDeck): StudySchedule[] {
  const updates = new Map(state.updates.map(row => [row.cardId, row]))
  const ids = new Set(activeCards(state).map(card => card.id))
  return [...state.base.schedules, ...(state.addedSchedules ?? [])].filter(row => ids.has(row.cardId)).map(row => updates.get(row.cardId) ?? row)
}

export function learningQueue(state: LearningDeck, now: number) {
  const bounds = localDayBounds(new Date(now)), settings = activeSettings(state)
  // Exact mobile effectiveNewCardLimit: weekdays, minute budget and daily goal are planning,
  // not a gate or an automatic increase of the saved new-card limit.
  const limit = settings.newCardsPerDay + (settings.extraDayStart === bounds.start ? settings.extraNewToday : 0)
  const schedules = new Map(liveSchedules(state).map(row => [row.cardId, row]))
  const cards = activeCards(state).map(card => {
    const schedule = schedules.get(card.id)
    if (!schedule) throw new Error(`Für Karte ${card.id} fehlt der gespeicherte FSRS-Zustand.`)
    return { id: card.id, createdAt: card.createdAt, state: schedule.state, dueAt: schedule.dueAt, introducedAt: schedule.introducedAt }
  })
  return { ...buildStudyQueue(cards, now, bounds.start, bounds.end, limit), limit,
    newTotal: cards.filter(card => card.state === 0).length,
    dueToday: cards.filter(card => card.state !== 0 && card.dueAt < bounds.end).length }
}

export function learningStats(state: LearningDeck, now: number) {
  const queue = learningQueue(state, now)
  const ids = new Set(activeCards(state).map(card => card.id))
  return { cardCount: ids.size, newTotal: queue.newTotal, newAvailable: queue.fresh.length,
    dueToday: queue.dueToday, dueNow: queue.due.length, introducedToday: queue.introducedToday, limit: queue.limit,
    reviewCount: [...state.base.reviews, ...state.reviews].filter(row => ids.has(row.cardId)).length, sessionCount: state.base.sessions.length + state.sessions.length,
    nextFutureDueAt: queue.nextFutureDueAt }
}

export function studyPlan(state: LearningDeck, now: number) {
  const queue = learningQueue(state, now), visit = state.visit
  const scope = visit?.scope ?? 'mixed'
  const focusIds = nextSessionFocusIds({ scope, previous: new Set(visit?.focusIds ?? []),
    dueIds: queue.due.map(row => row.id), freshIds: queue.fresh.map(row => row.id) })
  return { focusIds: [...focusIds], ...planScopedStudySession({ scope,
    due: queue.due.map(row => ({ ...row, queueKind: 'due' })), fresh: queue.fresh.map(row => ({ ...row, queueKind: 'new' })),
    future: queue.future, focusIds, memory: { failures: new Map(visit?.failures ?? []), seenIds: visit?.seenIds ?? [] }, now }) }
}

function reconcile(state: LearningDeck, now: number): LearningDeck {
  if (!state.visit) return state
  const plan = studyPlan(state, now)
  const same = plan.cards.some(card => card.id === state.visit!.currentCardId)
  return { ...state, visit: { ...state.visit, focusIds: plan.focusIds,
    currentCardId: same ? state.visit.currentCardId : plan.cards[0]?.id ?? null,
    answer: same ? state.visit.answer : '',
    phase: same ? state.visit.phase : state.visit.sourceFlow && plan.cards[0]?.queueKind === 'new' ? 'introduce' : 'question' } }
}

const stale = () => new Error('Die Sitzung wurde inzwischen geändert, möglicherweise in einem anderen Tab. Bitte den aktuellen Stand laden; es wurde keine weitere Bewertung gespeichert.')
function nextId(value: number) {
  if (!Number.isSafeInteger(value + 1) || value < 0) throw new Error('Der ID-Bereich ist ausgeschöpft. Es wurde nichts gespeichert.')
  return value + 1
}

/** Pure atomic command. No replay, no creation of missing FSRS snapshots, no imported-row writes. */
export function applyStudyCommand(current: LearningDeck, command: StudyCommand, now: number, counters: LearningCounters): {
  state: LearningDeck; counters: LearningCounters
} {
  if (!Number.isSafeInteger(now) || now < 0) throw new Error('Die Systemzeit ist ungültig.')
  if (current.deleted) throw new Error('Dieser Stapel ist entfernt. Bitte zuerst wiederherstellen.')
  if (command.kind === 'rate') {
    const prior = current.reviews.find(row => row.actionId === command.actionId)
    if (prior) {
      if (prior.cardId !== command.cardId || prior.rating !== command.rating || prior.visitId !== command.visitId) throw stale()
      return { state: current, counters } // Retry of an acknowledged/committed command is a no-op.
    }
  }
  if (command.expectedRevision !== current.revision) throw stale()
  let state = current
  if (command.kind === 'start') {
    if (!command.visitId || !['mixed', 'new', 'review'].includes(command.scope)) throw new Error('Ungültige Lernsession.')
    if (current.visit) throw new Error('Es gibt bereits eine unterbrochene oder laufende Sitzung. Bitte fortsetzen oder beenden.')
    state = reconcile({ ...current, visit: { id: command.visitId, startedAt: now, scope: command.scope, sessionId: null,
      status: 'active', currentCardId: null, phase: 'question', sourceFlow: command.sourceFlow, answer: '', failures: [], seenIds: [], focusIds: [] } }, now)
  } else {
    const visit = current.visit
    if (!visit || visit.id !== command.visitId) throw stale()
    if (command.kind === 'finish') state = { ...current, visit: null }
    else if (command.kind === 'pause') state = { ...current, visit: { ...visit, status: 'paused', answer: command.answer ?? visit.answer } }
    else if (command.kind === 'resume' || command.kind === 'refresh') {
      state = reconcile({ ...current, visit: { ...visit, status: command.kind === 'resume' ? 'active' : visit.status } }, now)
    } else {
      if (visit.status !== 'active' || visit.currentCardId === null) throw stale()
      if (!studyPlan(current, now).cards.some(card => card.id === visit.currentCardId)) throw stale()
      if (command.kind === 'answer') state = { ...current, visit: { ...visit, answer: (command.answer ?? '').slice(0, 10000) } }
      else if (command.kind === 'recall') state = { ...current, visit: { ...visit, phase: 'question', answer: '' } }
      else if (command.kind === 'reveal') state = { ...current, visit: { ...visit, phase: 'revealed', answer: (command.answer ?? visit.answer ?? '').slice(0, 10000) } }
      else if (command.kind === 'rate') {
        if (visit.phase !== 'revealed' || command.cardId !== visit.currentCardId || !command.actionId || ![1, 2, 3, 4].includes(command.rating)) throw stale()
        const previous = liveSchedules(current).find(row => row.cardId === command.cardId)!
        if (previous.lastReviewAt !== null && previous.lastReviewAt > now) throw new Error('Die letzte Bewertung liegt in der Zukunft. Bitte die Systemzeit prüfen. Der Lernstand bleibt erhalten.')
        const settled = settleStudyRating({ snapshot: previous, followUpPending: previous.followUpPending === true || previous.followUpPending === 1,
          introducedAt: previous.introducedAt, wasNew: previous.state === 0, rating: command.rating, now: new Date(now) })
        const updated: StudySchedule = { ...previous, ...settled.snapshot,
          introducedAt: previous.introducedAt ?? (previous.state === 0 ? now : null), followUpPending: settled.followUpPending }
        if (!Number.isSafeInteger(updated.dueAt) || !Number.isFinite(new Date(updated.dueAt).getTime())
          || !['stability', 'difficulty', 'elapsedDays', 'scheduledDays'].every(key => {
            const value = updated[key as 'stability' | 'difficulty' | 'elapsedDays' | 'scheduledDays']
            return Number.isFinite(value) && value >= 0
          }) || !['learningSteps', 'reps', 'lapses'].every(key => Number.isSafeInteger(updated[key as 'reps' | 'lapses' | 'learningSteps']) && updated[key as 'reps' | 'lapses' | 'learningSteps'] >= 0)) {
          throw new Error('Der Scheduler hat keinen gültigen Lernzustand geliefert. Die Bewertung wurde nicht gespeichert; der bisherige Lernstand bleibt erhalten.')
        }
        const reviewId = nextId(counters.reviewId)
        const sessionId = visit.sessionId ?? nextId(counters.sessionId)
        const sessions = visit.sessionId === null ? [...current.sessions, { id: sessionId, deckId: current.deckId, startedAt: visit.startedAt, cardIds: [command.cardId] }]
          : current.sessions.map(session => session.id !== sessionId || session.cardIds.includes(command.cardId) ? session : { ...session, cardIds: [...session.cardIds, command.cardId] })
        const memory = rememberStudyRating({ failures: new Map(visit.failures), seenIds: visit.seenIds }, command.cardId, command.rating)
        state = reconcile({ ...current, updates: [...current.updates.filter(row => row.cardId !== command.cardId), updated], sessions,
          reviews: [...current.reviews, { id: reviewId, cardId: command.cardId, rating: command.rating, reviewedAt: now,
            studySessionId: sessionId, actionId: command.actionId, visitId: visit.id }],
          visit: { ...visit, sessionId, currentCardId: null, phase: 'question', failures: [...memory.failures], seenIds: [...memory.seenIds] } }, now)
        counters = { ...counters, reviewId, sessionId: Math.max(counters.sessionId, sessionId) }
      }
    }
  }
  if (JSON.stringify(state.visit) === JSON.stringify(current.visit) && state.reviews === current.reviews) return { state: current, counters }
  return { state: { ...state, revision: current.revision + 1 }, counters }
}
