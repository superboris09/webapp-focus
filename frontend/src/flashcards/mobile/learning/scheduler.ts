import {
  createEmptyCard,
  fsrs,
  Rating,
  type Card,
  type FSRSHistory,
  type Grade,
} from 'ts-fsrs'

import type { ReviewRating } from './reviews'
import { LEARNING_STEPS, RELEARNING_STEPS, REQUEST_RETENTION } from './settings'

if (Rating.Again !== 1 || Rating.Hard !== 2 || Rating.Good !== 3 || Rating.Easy !== 4) {
  throw new Error('Die Bewertungsskala von ts-fsrs passt nicht zu den gespeicherten Werten 1 bis 4.')
}

/**
 * Existing review rows store only a real rating and a real timestamp.
 * FSRS state is rebuilt by replaying that log through the documented reschedule API.
 * Interval fuzz stays off because no fuzz value was ever stored, so no extra review
 * dates are created. Cards without a log stay new.
 */
const scheduler = fsrs({
  request_retention: REQUEST_RETENTION,
  enable_fuzz: false,
  enable_short_term: true,
  learning_steps: [...LEARNING_STEPS],
  relearning_steps: [...RELEARNING_STEPS],
})

export type FsrsSnapshot = {
  dueAt: number
  stability: number
  difficulty: number
  elapsedDays: number
  scheduledDays: number
  learningSteps: number
  reps: number
  lapses: number
  state: number
  lastReviewAt: number | null
}

export type ReplayResult = FsrsSnapshot & {
  introducedAt: number | null
}

export function ratingToGrade(rating: ReviewRating): Grade {
  switch (rating) {
    case 1:
      return Rating.Again
    case 2:
      return Rating.Hard
    case 3:
      return Rating.Good
    case 4:
      return Rating.Easy
  }
}

export function createNewSnapshot(now: Date): FsrsSnapshot {
  return snapshotFromCard(createEmptyCard(now))
}

export function replayReviewLog(
  reviews: { rating: ReviewRating; reviewedAt: number }[]
): ReplayResult {
  if (reviews.length === 0) {
    return { ...createNewSnapshot(new Date()), introducedAt: null }
  }

  const ordered = [...reviews].sort((left, right) => left.reviewedAt - right.reviewedAt)
  const introducedAt = ordered[0].reviewedAt
  const seed = createEmptyCard(introducedAt)
  const history: FSRSHistory[] = ordered.map((review) => ({
    rating: ratingToGrade(review.rating),
    review: new Date(review.reviewedAt),
  }))
  const replayed = scheduler.reschedule(seed, history, {
    first_card: seed,
    skipManual: true,
    reviewsOrderBy: (left, right) => new Date(left.review).getTime() - new Date(right.review).getTime(),
  })
  const last = replayed.collections[replayed.collections.length - 1]

  if (!last) {
    return { ...createNewSnapshot(new Date(introducedAt)), introducedAt: null }
  }

  return { ...snapshotFromCard(last.card), introducedAt }
}

export function applyRating(snapshot: FsrsSnapshot, rating: ReviewRating, now: Date): FsrsSnapshot {
  const scheduled = scheduler.next(cardFromSnapshot(snapshot), now, ratingToGrade(rating))

  return snapshotFromCard(scheduled.card)
}

/** Reads the current recall probability. Does not change the stored schedule. */
export function currentRetrievability(snapshot: FsrsSnapshot, now: Date): number {
  const value = scheduler.get_retrievability(cardFromSnapshot(snapshot), now, false)

  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return 0
  }

  return Math.min(1, Math.max(0, value))
}

function snapshotFromCard(card: Card): FsrsSnapshot {
  return {
    dueAt: card.due.getTime(),
    stability: card.stability,
    difficulty: card.difficulty,
    elapsedDays: card.elapsed_days,
    scheduledDays: card.scheduled_days,
    learningSteps: card.learning_steps,
    reps: card.reps,
    lapses: card.lapses,
    state: card.state,
    lastReviewAt: card.last_review ? card.last_review.getTime() : null,
  }
}

function cardFromSnapshot(snapshot: FsrsSnapshot): Card {
  return {
    due: new Date(snapshot.dueAt),
    stability: snapshot.stability,
    difficulty: snapshot.difficulty,
    elapsed_days: snapshot.elapsedDays,
    scheduled_days: snapshot.scheduledDays,
    learning_steps: snapshot.learningSteps,
    reps: snapshot.reps,
    lapses: snapshot.lapses,
    state: snapshot.state,
    last_review: snapshot.lastReviewAt === null ? undefined : new Date(snapshot.lastReviewAt),
  }
}
