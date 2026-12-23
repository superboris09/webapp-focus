import { formatLocalDue, localDayBounds } from '../../learning/day'
import { t } from '../../../../i18n/translate'

export type HistoryEntry = {
  kind: 'day'
  dayStart: number
  cardIds: number[]
}

export type StoredSession = {
  id: number
  startedAt: number
  cardIds: readonly number[]
}

export type HistoryReview = {
  cardId: number
  reviewedAt: number
  sessionId: number | null
}

export function voluntaryPracticeNote(): string {
  return t('flashcards.history.voluntaryNote')
}

export function dueReviewAction(dueCount: number): 'study' | 'history' {
  return dueCount > 0 ? 'study' : 'history'
}

/**
 * Stored sessions and ratings stay as they are.
 * The overview groups them by the local calendar day of the review time.
 * A session card without a rating falls back to the session start.
 * The same card is listed once per day, in the order it was first studied that day.
 */
export function buildStudyHistory(input: {
  sessions: readonly StoredSession[]
  reviews: readonly HistoryReview[]
}): HistoryEntry[] {
  const covered = new Set<string>()
  const points: { cardId: number; at: number }[] = []

  for (const review of input.reviews) {
    points.push({ cardId: review.cardId, at: review.reviewedAt })

    if (review.sessionId !== null) {
      covered.add(`${review.sessionId}:${review.cardId}`)
    }
  }

  for (const session of input.sessions) {
    for (const cardId of session.cardIds) {
      if (covered.has(`${session.id}:${cardId}`)) {
        continue
      }

      points.push({ cardId, at: session.startedAt })
    }
  }

  points.sort((left, right) => left.at - right.at || left.cardId - right.cardId)

  const days = new Map<number, number[]>()

  for (const point of points) {
    const dayStart = localDayBounds(new Date(point.at)).start
    const cards = days.get(dayStart) ?? []
    cards.push(point.cardId)
    days.set(dayStart, cards)
  }

  return [...days.entries()]
    .map(([dayStart, cardIds]) => ({
      kind: 'day' as const,
      dayStart,
      cardIds: distinct(cardIds),
    }))
    .sort((left, right) => right.dayStart - left.dayStart)
}

export function historyEntryTitle(entry: HistoryEntry): string {
  return formatLocalDue(entry.dayStart)
}

export function historyEntryCount(entry: HistoryEntry): string {
  return entry.cardIds.length === 1 ? t('flashcards.history.oneCard') : t('flashcards.history.cards', { count: entry.cardIds.length })
}

export function historyEntryKindLabel(_entry: HistoryEntry): string {
  return t('flashcards.history.day')
}

export function historyEntryNote(entry: HistoryEntry): string | null {
  if (entry.cardIds.length === 0) {
    return t('flashcards.history.missingCards')
  }

  return null
}

function distinct(ids: readonly number[]): number[] {
  const seen = new Set<number>()
  const unique: number[] = []

  for (const id of ids) {
    if (seen.has(id)) {
      continue
    }

    seen.add(id)
    unique.push(id)
  }

  return unique
}
