import { readAccountSession, requestEndGuest, type AccountSession } from './accountClient'

/** Per-tab marker. sessionStorage survives reloads and is empty in a new tab. */
export const GUEST_TAB_KEY = 'focus-guest-tab'

export const SESSION_CHANGED_EVENT = 'focus-session-changed'

export function notifySessionChanged(): void {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new Event(SESSION_CHANGED_EVENT))
}

type TabStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

let boot: Promise<AccountSession> | null = null

export function readGuestTabMarker(storage: TabStorage = sessionStorage): string | null {
  try {
    const value = storage.getItem(GUEST_TAB_KEY)
    return value && value.length > 0 ? value : null
  } catch {
    return null
  }
}

export function writeGuestTabMarker(storage: TabStorage = sessionStorage, marker = '1'): void {
  try {
    storage.setItem(GUEST_TAB_KEY, marker)
  } catch {
    // Private mode can refuse sessionStorage. The guest cookie still works for this load.
  }
}

export function clearGuestTabMarker(storage: TabStorage = sessionStorage): void {
  try {
    storage.removeItem(GUEST_TAB_KEY)
  } catch {
    // Ignore a blocked store.
  }
}

/**
 * A leftover guest cookie in a new tab has no sessionStorage marker.
 * Wipe that guest before the rest of the app reads the session.
 */
export async function reconcileGuestSession(
  storage: TabStorage = sessionStorage,
): Promise<AccountSession> {
  const session = await readAccountSession()
  if (session.state !== 'in' || session.student.isGuest !== true) {
    if (session.state === 'out') clearGuestTabMarker(storage)
    return session
  }
  if (readGuestTabMarker(storage)) return session
  await requestEndGuest()
  clearGuestTabMarker(storage)
  return { state: 'out' }
}

export function ensureGuestSessionReady(storage: TabStorage = sessionStorage): Promise<AccountSession> {
  if (!boot) boot = reconcileGuestSession(storage)
  return boot
}

export function resetGuestSessionBootForTests(): void {
  boot = null
}
