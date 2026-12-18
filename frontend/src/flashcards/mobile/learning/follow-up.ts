import { State } from 'ts-fsrs'

import type { ReviewRating } from './reviews'
import { applyRating, type FsrsSnapshot } from './scheduler'
import { SAME_SESSION_STEP_MS } from './settings'
import { localDayBounds } from './day'

export function nextLocalDayStart(now: Date): number {
  return localDayBounds(now).end
}

/**
 * One-time scheduling constraint for a card introduced today.
 * FSRS still produces the snapshot. This only pulls a graduated due time
 * forward to 00:00 on the next local day, and only while the flag is set.
 * Short learning steps stay on the FSRS due time.
 * A later calendar day clears the flag and leaves the FSRS due time untouched.
 */
export function constrainFollowUp(input: {
  pending: boolean
  introducedAt: number
  reviewedAt: number
  snapshot: FsrsSnapshot
}): { pending: boolean; dueAt: number } {
  if (!input.pending) {
    return { pending: false, dueAt: input.snapshot.dueAt }
  }

  const introducedDay = localDayBounds(new Date(input.introducedAt)).start
  const reviewedDay = localDayBounds(new Date(input.reviewedAt)).start

  if (reviewedDay > introducedDay) {
    return { pending: false, dueAt: input.snapshot.dueAt }
  }

  if (keepsShortStep(input.snapshot, input.reviewedAt)) {
    return { pending: true, dueAt: input.snapshot.dueAt }
  }

  return { pending: true, dueAt: nextLocalDayStart(new Date(input.reviewedAt)) }
}

export function settleStudyRating(input: {
  snapshot: FsrsSnapshot
  followUpPending: boolean
  introducedAt: number | null
  wasNew: boolean
  rating: ReviewRating
  now: Date
}): { snapshot: FsrsSnapshot; introducedAt: number | null; followUpPending: boolean } {
  const updated = applyRating(input.snapshot, input.rating, input.now)
  const introducedAt = input.wasNew ? input.now.getTime() : input.introducedAt
  const pending = input.wasNew || input.followUpPending

  if (!pending || introducedAt === null) {
    return { snapshot: updated, introducedAt, followUpPending: false }
  }

  const constrained = constrainFollowUp({
    pending: true,
    introducedAt,
    reviewedAt: input.now.getTime(),
    snapshot: updated,
  })

  return {
    snapshot: { ...updated, dueAt: constrained.dueAt },
    introducedAt,
    followUpPending: constrained.pending,
  }
}

function keepsShortStep(snapshot: FsrsSnapshot, reviewedAt: number): boolean {
  const learning = snapshot.state === State.Learning || snapshot.state === State.Relearning
  const delay = snapshot.dueAt - reviewedAt

  return learning && delay >= 0 && delay <= SAME_SESSION_STEP_MS
}
