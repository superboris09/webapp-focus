/** How long a guest may sit idle before the server deletes the account. */
export const GUEST_IDLE_MS = 12 * 60 * 60 * 1000

/** Absolute lifetime of a guest account, even if the tab stays open. */
export const GUEST_TTL_MS = 24 * 60 * 60 * 1000

/** Avoid writing last_active_at on every request. */
export const GUEST_TOUCH_MS = 60 * 1000

/** How often the process looks for expired guest accounts. */
export const GUEST_CLEANUP_MS = 15 * 60 * 1000

export const GUEST_USERNAME_PREFIX = 'guest_'
