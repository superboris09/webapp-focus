import { stopFocusSession, type SessionMode } from './focusSession'

const SESSION_KEY = 'focus.liveRun'
const LOCAL_KEY = 'focus.liveRuns'
const TAB_KEY = 'focus.tab'
const PAGE_KEY = 'focus.pageId'
/** Stop trying a closed tab after this many visits that do not confirm a stop. */
export const MAX_STOP_ATTEMPTS = 8
/** Drop a stored run that has been waiting this long, so a lost reply cannot retry forever. */
export const MAX_STORED_RUN_AGE_MS = 24 * 60 * 60 * 1000

let pageId: string | undefined
let previousPageId: string | undefined

/** A new id for this document. The previous load's id is kept so a reload can name it. */
export function currentPageId(storage?: StorageLike): string | undefined {
  if (pageId) return pageId
  const target = storage ?? (typeof sessionStorage === 'undefined' ? undefined : sessionStorage)
  if (!target) return undefined
  const previous = target.getItem(PAGE_KEY)
  previousPageId = previous && previous !== '' ? previous : undefined
  pageId = crypto.randomUUID()
  target.setItem(PAGE_KEY, pageId)
  return pageId
}

export function replacedPageId(): string | undefined {
  return previousPageId
}
export const POMODORO_STALE_MS = 20_000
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
  /** Set when the page hides without a confirmed reload. Cleared when that same tab resumes. */
  leftAt?: number
  /** Generation returned when a reload continued this session. Sent with the next leave-stop. */
  resumeGeneration?: number
  /** How many times a later visit has tried to stop this run. */
  stopAttempts?: number
  /** The page load that owns this run. A later visit sends this id, not its own. */
  pageId?: string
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

/**
 * This document was loaded by a reload, including the toolbar button, the menu,
 * and pull-to-refresh. F5 and Cmd+R are also reloads. The check is read on the
 * new page; the previous page cannot see this value during pagehide.
 */
export function loadWasReload(navigationType: string | undefined = readNavigationType()): boolean {
  return navigationType === 'reload'
}

export function readNavigationType(): string | undefined {
  if (typeof performance === 'undefined' || typeof performance.getEntriesByType !== 'function') return undefined
  const entry = performance.getEntriesByType('navigation')[0] as { type?: string } | undefined
  return entry?.type
}

/**
 * Keep the running timer only for a confirmed reload (F5, Cmd+R, or a navigation
 * event) or when the browser is freezing the page to come back. A reload button
 * looks the same as closing the tab here: the page is still visible, and there
 * is no reload flag. That case is marked with leftAt instead of stopped immediately.
 */
export function shouldKeepSessionOnHide(input: { persisted: boolean; reloadRequested: boolean }): boolean {
  return input.persisted || input.reloadRequested
}

export function stampLeftAt(session: StorageLike, local: StorageLike, now: number): PersistedRun | null {
  const current = readTabRun(session)
  if (!current) return null
  const page = currentPageId(session)
  const next = { ...current, leftAt: now, ...(page ? { pageId: page } : {}) }
  writeTabRun(session, local, next)
  return next
}

export function clearLeftAt(session: StorageLike, local: StorageLike): void {
  const current = readTabRun(session)
  if (!current || current.leftAt === undefined) return
  const next = { ...current }
  delete next.leftAt
  writeTabRun(session, local, next)
}

/** What to do with a run found in this tab when the page loads. */
export function planStoredRun(
  saved: PersistedRun | null,
  now: number,
  reloaded: boolean,
): 'resume' | 'stop' | 'none' {
  if (!saved) return 'none'
  if (!(saved.deadlineMs > now)) return 'stop'
  if (saved.leftAt !== undefined && !reloaded) return 'stop'
  return 'resume'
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

const releases = new Map<string, () => void>()
const heldLocks = new Set<string>()

export function pomodoroLockName(runId: string): string {
  return `focus-pomodoro:${runId}`
}

type RunLockClient = {
  request(name: string, callback: () => Promise<unknown>): Promise<unknown>
  query(): Promise<{ held?: ReadonlyArray<{ name?: string }> }>
}

/**
 * Hold this run's lock until the tab releases it or the page goes away.
 * Resolves once this tab holds the lock, not when the lock is later released.
 * Another tab can see the lock. A hidden tab does not need a timer to keep it.
 */
export function holdRunLock(runId: string, locks: RunLockClient | undefined = browserLocks()): Promise<void> {
  if (!locks || releases.has(runId)) return Promise.resolve()
  let release: () => void = () => {}
  const untilRelease = new Promise<void>((resolve) => {
    release = resolve
  })
  releases.set(runId, release)
  return new Promise((resolve, reject) => {
    try {
      void Promise.resolve(
        locks.request(pomodoroLockName(runId), () => {
          heldLocks.add(runId)
          resolve()
          return untilRelease
        }),
      ).catch((error: unknown) => {
        releases.delete(runId)
        reject(error instanceof Error ? error : new Error('pomodoro lock failed'))
      })
    } catch (error) {
      releases.delete(runId)
      reject(error instanceof Error ? error : new Error('pomodoro lock failed'))
    }
  })
}

export function releaseRunLock(runId: string): void {
  const release = releases.get(runId)
  heldLocks.delete(runId)
  if (!release) return
  releases.delete(runId)
  release()
}

export function runLocksAvailable(locks: RunLockClient | undefined = browserLocks()): boolean {
  return Boolean(locks)
}

/** True only after this document has actually been granted the run lock. */
export function thisTabHoldsRunLock(runId: string): boolean {
  return heldLocks.has(runId)
}

/**
 * Another tab's run is abandoned when its lock is free and either the countdown
 * ended a short while ago, or the page was hidden without a confirmed reload
 * and that grace has passed. A lock that is still held is never abandoned.
 * The grace also covers the moment a reload drops the lock before the same tab
 * picks it up again.
 */
export async function abandonedRuns(
  local: StorageLike,
  thisTab: string,
  now: number,
  locks: Pick<RunLockClient, 'query'> | null | undefined = browserLocks(),
): Promise<PersistedRun[]> {
  const others = readLocalRuns(local).filter((run) => run.tabId !== thisTab)
  const due = others.filter((run) => runIsDue(run, now))
  if (!locks) return due
  try {
    const snapshot = await locks.query()
    const held = new Set(
      (snapshot.held ?? []).map((lock) => lock.name).filter((name): name is string => typeof name === 'string'),
    )
    return due.filter((run) => !held.has(pomodoroLockName(run.id)))
  } catch {
    return due
  }
}

function runIsDue(run: PersistedRun, now: number): boolean {
  return pastDeadline(run, now) || (typeof run.leftAt === 'number' && now > run.leftAt + POMODORO_STALE_MS)
}

function pastDeadline(run: PersistedRun, now: number): boolean {
  return now > run.deadlineMs + POMODORO_STALE_MS
}

function browserLocks(): RunLockClient | undefined {
  if (typeof navigator === 'undefined') return undefined
  const locks = navigator.locks
  return locks ? (locks as unknown as RunLockClient) : undefined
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
  void stopFocusSession(
    run.id,
    undefined,
    run.capability,
    run.durationSeconds,
    run.leftAt,
    run.resumeGeneration,
    currentPageId(),
  ).catch(() => {
    /* a later visit stops the same session */
  })
}

export function storedRunIsExpired(run: PersistedRun, now: number): boolean {
  const stamp = run.leftAt ?? run.updatedAt
  return now - stamp > MAX_STORED_RUN_AGE_MS
}

/** Drop the local copy once the server has stopped the session, or the retries/age have run out. */
export function shouldForgetStoredRun(
  run: PersistedRun,
  outcome: 'stopped' | 'running' | 'retry' | 'gone',
  now: number,
): boolean {
  if (outcome === 'stopped' || outcome === 'gone') return true
  if (storedRunIsExpired(run, now)) return true
  if (outcome !== 'running') return false
  return (run.stopAttempts ?? 0) + 1 >= MAX_STOP_ATTEMPTS
}

export function recordStopAttempt(local: StorageLike, runId: string): void {
  try {
    const next = readLocalRuns(local).map((run) =>
      run.id === runId ? { ...run, stopAttempts: (run.stopAttempts ?? 0) + 1 } : run,
    )
    if (next.length === 0) local.removeItem(LOCAL_KEY)
    else local.setItem(LOCAL_KEY, JSON.stringify(next))
  } catch {
    /* the next visit can count again */
  }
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
  const leftAt = typeof record.leftAt === 'number' && Number.isFinite(record.leftAt) ? record.leftAt : undefined
  const resumeGeneration =
    typeof record.resumeGeneration === 'number' && Number.isInteger(record.resumeGeneration) && record.resumeGeneration >= 0
      ? record.resumeGeneration
      : undefined
  const stopAttempts =
    typeof record.stopAttempts === 'number' && Number.isInteger(record.stopAttempts) && record.stopAttempts > 0
      ? record.stopAttempts
      : undefined
  const pageId = typeof record.pageId === 'string' && record.pageId.length > 0 ? record.pageId : undefined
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
    ...(leftAt !== undefined ? { leftAt } : {}),
    ...(resumeGeneration !== undefined ? { resumeGeneration } : {}),
    ...(stopAttempts !== undefined ? { stopAttempts } : {}),
    ...(pageId !== undefined ? { pageId } : {}),
  }
}
