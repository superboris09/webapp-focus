import { stopFocusSession, type SessionMode } from './focusSession'

const SESSION_KEY = 'focus.liveRun'
const LOCAL_KEY = 'focus.liveRuns'
const TAB_KEY = 'focus.tab'
const STALE_MS = 20_000
const MAX_STORED = 8

export type PersistedRun = {
  tabId: string
  id: string
  capability: string
  mode: SessionMode
  durationSeconds: number
  localKey: string
  startedAt: string
  deadlineMs: number
  updatedAt: number
}

type StorageLike = {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

let reloadPlanned = false

export function noteReload(): void {
  reloadPlanned = true
}

export function noteOtherNavigation(): void {
  reloadPlanned = false
}

export function reloadWasRequested(): boolean {
  return reloadPlanned
}

export function resetLeaveForTests(): void {
  reloadPlanned = false
}

/** Remember a reload so the page can resume instead of stopping the session. */
export function watchLeave(target: Window): () => void {
  const nav = (target as Window & { navigation?: EventTarget }).navigation
  const onNavigate = (event: Event) => {
    const type = (event as { navigationType?: string }).navigationType
    if (type === 'reload') noteReload()
    else noteOtherNavigation()
  }
  nav?.addEventListener('navigate', onNavigate)
  const onKey = (event: KeyboardEvent) => {
    const key = event.key.toLowerCase()
    if (key === 'f5' || (key === 'r' && (event.metaKey || event.ctrlKey))) noteReload()
  }
  target.addEventListener('keydown', onKey)
  return () => {
    nav?.removeEventListener('navigate', onNavigate)
    target.removeEventListener('keydown', onKey)
  }
}

export function tabId(storage: StorageLike): string {
  const existing = storage.getItem(TAB_KEY)
  if (existing && /^[0-9a-f-]{36}$/i.test(existing)) return existing
  const id = crypto.randomUUID()
  storage.setItem(TAB_KEY, id)
  return id
}

export function readTabRun(storage: StorageLike): PersistedRun | null {
  return parseRun(readJson(storage, SESSION_KEY))
}

export function writeTabRun(session: StorageLike, local: StorageLike, run: PersistedRun): void {
  try {
    const stamped = { ...run, updatedAt: Number.isFinite(run.updatedAt) ? run.updatedAt : Date.now() }
    session.setItem(SESSION_KEY, JSON.stringify(stamped))
    const all = readLocalRuns(local).filter((item) => item.tabId !== stamped.tabId && item.id !== stamped.id)
    all.push(stamped)
    const kept = all.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, MAX_STORED)
    local.setItem(LOCAL_KEY, JSON.stringify(kept))
  } catch {
    /* the countdown still runs when this browser cannot store it */
  }
}

export function clearTabRun(session: StorageLike, local: StorageLike, tab: string): void {
  try {
    const current = readTabRun(session)
    session.removeItem(SESSION_KEY)
    const kept = readLocalRuns(local).filter((item) => item.tabId !== tab && item.id !== current?.id)
    if (kept.length === 0) local.removeItem(LOCAL_KEY)
    else local.setItem(LOCAL_KEY, JSON.stringify(kept))
  } catch {
    /* a later visit uses the copy that is still there */
  }
}

/** Runs whose tab has been gone long enough that the session would otherwise stay running. */
export function abandonedRuns(local: StorageLike, thisTab: string, now: number): PersistedRun[] {
  return readLocalRuns(local).filter((run) => run.tabId !== thisTab && now - run.updatedAt > STALE_MS)
}

export function dropRuns(local: StorageLike, ids: readonly string[]): void {
  try {
    const gone = new Set(ids)
    const kept = readLocalRuns(local).filter((run) => !gone.has(run.id))
    if (kept.length === 0) local.removeItem(LOCAL_KEY)
    else local.setItem(LOCAL_KEY, JSON.stringify(kept))
  } catch {
    /* the stale copy can be stopped again on the next visit */
  }
}

export function stopKeepalive(run: PersistedRun): void {
  void stopFocusSession(run.id, undefined, run.capability).catch(() => {
    /* a later visit stops the same session */
  })
}

/**
 * A 401 or a missed network call keeps the countdown.
 * A missing session (404 or 409) is already closed.
 */
export function failureKeepsCountdown(status: number | null): boolean {
  if (status === null || status === 401) return true
  if (status === 404 || status === 409) return false
  return status >= 500
}

function readLocalRuns(storage: StorageLike): PersistedRun[] {
  const parsed = readJson(storage, LOCAL_KEY)
  if (!Array.isArray(parsed)) return []
  return parsed.map(parseRun).filter((run): run is PersistedRun => run !== null)
}

function readJson(storage: StorageLike, key: string): unknown {
  try {
    const raw = storage.getItem(key)
    if (!raw) return null
    return JSON.parse(raw) as unknown
  } catch {
    return null
  }
}

function parseRun(value: unknown): PersistedRun | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  if (typeof record.tabId !== 'string' || typeof record.id !== 'string' || typeof record.capability !== 'string') {
    return null
  }
  if (record.mode !== 'work' && record.mode !== 'pause') return null
  if (typeof record.localKey !== 'string' || typeof record.startedAt !== 'string') return null
  if (!Number.isFinite(record.durationSeconds) || !Number.isFinite(record.deadlineMs) || !Number.isFinite(record.updatedAt)) {
    return null
  }
  return {
    tabId: record.tabId,
    id: record.id,
    capability: record.capability,
    mode: record.mode,
    durationSeconds: record.durationSeconds as number,
    localKey: record.localKey,
    startedAt: record.startedAt,
    deadlineMs: record.deadlineMs as number,
    updatedAt: record.updatedAt as number,
  }
}
