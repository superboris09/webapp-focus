export const REQUEST_RETENTION = 0.9

/** Default daily cap for new cards when a deck has no saved limit yet. */
export const NEW_CARDS_PER_DAY = 5

/**
 * ts-fsrs short-term steps. Again/Hard stay on the first step; Good moves to the next.
 * These are passed into the existing scheduler and are not a separate algorithm.
 */
export const LEARNING_STEPS = ['1m', '10m'] as const

/** ts-fsrs steps after a lapse from the review state. */
export const RELEARNING_STEPS = ['10m'] as const

/** Keep the session open while the next FSRS step is still one of these short steps. */
export const SAME_SESSION_STEP_MS = 30 * 60 * 1000
