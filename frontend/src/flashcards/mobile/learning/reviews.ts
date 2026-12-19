export const REVIEW_RATINGS = [1, 2, 3, 4] as const;

export type ReviewRating = (typeof REVIEW_RATINGS)[number];

export const REVIEW_RATING_LABELS: Record<ReviewRating, string> = {
  1: 'Vergessen',
  2: 'Schwer',
  3: 'Gut',
  4: 'Einfach',
};

export type SessionCounts = Record<ReviewRating, number>;

export const EMPTY_SESSION_COUNTS: SessionCounts = {
  1: 0,
  2: 0,
  3: 0,
  4: 0,
};

export function isReviewRating(value: number): value is ReviewRating {
  return (REVIEW_RATINGS as readonly number[]).includes(value);
}
