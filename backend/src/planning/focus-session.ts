import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'

import { UniqueConstraintError } from '../storage/errors.js'
import type { FocusCancellationRow, FocusSessionRepository, FocusSessionRow } from './repository.js'

export type FocusSessionStatus = 'running' | 'stopped'
export type FocusSessionMode = 'work' | 'pause'
export type FocusSessionRange = 'week' | 'month'

export type RunningFocusSession = {
  id: string
  mode: FocusSessionMode
  durationSeconds: number
  startedAt: string
  status: 'running'
  /** Echoed only when this create carried a client capability. */
  capability?: string
  /** Present after a reload continues the session. The next leave-stop must echo it. */
  resumeGeneration?: number
  moduleId?: string | null
  taskId?: string | null
}

export type StoppedFocusSession = {
  id: string
  mode: FocusSessionMode
  status: 'stopped'
  elapsedSeconds: number
}

export type FocusSessionSnapshot = {
  id: string
  mode: FocusSessionMode
  durationSeconds: number
  startedAt: string
  status: FocusSessionStatus
  remainingSeconds: number
}

export type FocusSessionHistoryItem = {
  id: string
  mode: FocusSessionMode
  durationSeconds: number
  elapsedSeconds: number
  startedAt: string
  stoppedAt: string | null
  status: FocusSessionStatus
  moduleId?: string | null
  taskId?: string | null
}

/** Matches the timer inputs: at least one second, at most 99:59:59. */
export const MIN_DURATION_SECONDS = 1
export const MAX_DURATION_SECONDS = 99 * 60 * 60 + 59 * 60 + 59

const WEEK_MS = 7 * 24 * 60 * 60 * 1000
const MONTH_MS = 30 * 24 * 60 * 60 * 1000
/** A reload can undo a tab-close stop for this long, then the close stands. */
const RELOAD_REOPEN_MS = 120_000
/**
 * A row still marked running this long after the timer maximum is closed for good.
 * The maximum is the same cap an extended session can claim, so a live +5 minutes
 * cannot be closed early. A read does not write anything shorter than that.
 */
const ABANDON_GRACE_MS = 10 * 60 * 1000
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
/** 32 bytes, base64url, no padding. Same shape `crypto.randomBytes` produces. */
const CAPABILITY = /^[A-Za-z0-9_-]{43}$/

export type FocusSessionContext = {
  now?: Date
  studentId?: string | null
  mode?: FocusSessionMode
  /** Client-minted id. Must be sent together with `capability`. */
  id?: string
  capability?: string
  /**
   * Length after a client-side extend. Honoured only when it is an integer
   * at least as long as the stored session and within the timer maximum.
   * It cannot make the recorded time longer than the clock.
   */
  durationSeconds?: number
  /** When the tab left, if this stop is a close rather than the Stop button. */
  leftAt?: Date
  /** Generation this client continued under. An older leave-stop is ignored. */
  resumeGeneration?: number
  /** This document load. A close from an older load is ignored. */
  pageId?: string
  /** The page load this one replaced, when the user reloaded. */
  previousPageId?: string
  /** Optional timetable module chosen when the session starts. */
  moduleId?: string | null
  /** Optional timetable task chosen when the session starts. */
  taskId?: string | null
}

export type FocusSessionErrorCode =
  | 'invalid_duration'
  | 'invalid_mode'
  | 'invalid_credentials'
  | 'not_found'
  | 'cancelled'
  | 'already_stopped'
  | 'over_capacity'
  | 'rate_limited'

export class FocusSessionError extends Error {
  constructor(readonly code: FocusSessionErrorCode) {
    super(code)
    this.name = 'FocusSessionError'
  }
}

export function isFocusSessionMode(value: unknown): value is FocusSessionMode {
  return value === 'work' || value === 'pause'
}

/**
 * Bounds for pre-create cancellations. Session rows themselves stay in SQLite
 * for history; these limits only stop a flood of cancellations from erasing
 * one that was already stored.
 */
export type CancellationLimits = {
  tombstoneTtlMs: number
  /** Distinct session ids that may hold a live cancellation. */
  maxTombstones: number
  cancellationWindowMs: number
  /** New capability rows per window. Refreshing one already stored is free. */
  maxCancellationInsertsPerWindow: number
}

export const defaultCancellationLimits: CancellationLimits = {
  tombstoneTtlMs: 10 * 60 * 1000,
  maxTombstones: 2_000,
  cancellationWindowMs: 60_000,
  maxCancellationInsertsPerWindow: 100_000,
}

/** A leave-stop that arrived after this reload already continued the session. */
export type KeptFocusSession = {
  id: string
  mode: FocusSessionMode
  status: 'running'
  elapsedSeconds: number
}

export type FocusSessionStore = {
  startFocusSession(durationSeconds: number, context?: FocusSessionContext): RunningFocusSession
  endFocusSession(id: string, context?: FocusSessionContext): StoppedFocusSession | KeptFocusSession
  /** A reloaded page is still here. Reopen a stop from the moment the page hid, for a short while. */
  continueFocusSession(id: string, context?: FocusSessionContext): RunningFocusSession
  getFocusSession(id: string, context?: FocusSessionContext): FocusSessionSnapshot
  listFocusSessions(range: FocusSessionRange, studentId: string, now?: Date): FocusSessionHistoryItem[]
}

export function mintFocusCredentials(): { id: string; capability: string } {
  return {
    id: randomUUID(),
    capability: randomBytes(32).toString('base64url'),
  }
}

type MissingStop = {
  kind: 'missing'
  recorded: 'stored' | 'rate_limited' | 'over_capacity' | 'absent'
}

type StopOutcome =
  | MissingStop
  | { kind: 'stopped'; body: StoppedFocusSession }
  | { kind: 'kept'; body: KeptFocusSession }
  | { kind: 'failed' }

/**
 * Focus timers for one repository. A row started while a student is signed in
 * stores that student's id. Other students get the same not-found result as a
 * missing id. An anonymous row with no capability stays unattached and readable.
 * A row started with a client capability also requires that capability, so one
 * client cannot read or stop another client's session by id alone.
 * A stop that arrives before create is stored until it expires. Nothing deletes
 * one capability's cancellation to make room for another. Remaining time is
 * derived from startedAt when a running session is read. Nothing ticks in the
 * background.
 */
export function createFocusSessions(
  repo: FocusSessionRepository,
  options?: { limits?: Partial<CancellationLimits> },
): FocusSessionStore {
  const limits: CancellationLimits = { ...defaultCancellationLimits, ...options?.limits }

  return {
    startFocusSession(durationSeconds, context = {}) {
      if (!isValidDuration(durationSeconds)) throw new FocusSessionError('invalid_duration')
      const mode = resolveMode(context.mode)
      const credentials = resolveCredentials(context)
      const now = context.now ?? new Date()
      const studentId = context.studentId ?? null
      const started = repo.transaction(() => {
        repo.purgeCancellations(now.toISOString())
        if (credentials.capability) {
          const hash = hashCapability(credentials.capability)
          if (repo.findCancellation(credentials.id, hash, now.toISOString())) {
            return { cancelled: true as const }
          }
        }
        const existing = repo.findById(credentials.id)
        if (existing) return resumeOrRefuse(existing, studentId, credentials.capability)
        const session: FocusSessionRow = {
          id: credentials.id,
          mode,
          durationSeconds,
          startedAt: now.toISOString(),
          status: 'running',
          stoppedAt: null,
          elapsedSeconds: null,
          studentId,
          capabilityHash: credentials.capability ? hashCapability(credentials.capability) : null,
          stopReason: null,
          resumeGeneration: 0,
          pageTrack: null,
          moduleId: context.moduleId ?? null,
          taskId: context.taskId ?? null,
        }
        try {
          repo.insert(session)
        } catch (error) {
          if (!(error instanceof UniqueConstraintError)) throw error
          const again = repo.findById(credentials.id)
          if (!again) return { missing: true as const }
          return resumeOrRefuse(again, studentId, credentials.capability)
        }
        return { session }
      })
      if ('cancelled' in started) throw new FocusSessionError('cancelled')
      if ('missing' in started) throw new FocusSessionError('not_found')
      if ('stopped' in started) throw new FocusSessionError('already_stopped')
      return toRunning(started.session, credentials.capability)
    },

    endFocusSession(id, context = {}) {
      const now = context.now ?? new Date()
      const studentId = context.studentId ?? null
      const outcome: StopOutcome = repo.transaction(() => {
        repo.purgeCancellations(now.toISOString())
        const found = findSession(repo, id)
        if (!found.session || !canSee(found.session, studentId, context.capability)) {
          if (found.session) return { kind: 'missing', recorded: 'absent' }
          if (!isUuid(found.key) || !context.capability || !isCapability(context.capability)) {
            return { kind: 'missing', recorded: 'absent' }
          }
          return {
            kind: 'missing',
            recorded: rememberCancellation(repo, limits, found.key, context.capability, now),
          }
        }
        if (found.session.status === 'stopped') {
          if (context.leftAt && context.pageId) {
            repo.setPageTrack(found.session.id, noteClose(found.session.pageTrack, context.pageId))
          }
          return { kind: 'stopped', body: toStopped(found.session) }
        }
        if (context.leftAt && leaveStopIsStale(found.session, context)) {
          return {
            kind: 'kept',
            body: { id: found.session.id, mode: found.session.mode, status: 'running', elapsedSeconds: 0 },
          }
        }
        const times = stopTimes(
          found.session.durationSeconds,
          context.durationSeconds,
          found.session.startedAt,
          now,
          context.leftAt,
        )
        const elapsedSeconds = times.elapsedSeconds
        const stoppedAt = now.toISOString()
        const reason = context.leftAt ? 'leave' : 'user'
        const changes = repo.markStopped(
          found.session.id,
          stoppedAt,
          elapsedSeconds,
          times.durationSeconds,
          reason,
        )
        if (changes === 0) {
          const again = repo.findById(found.session.id)
          if (again && again.status === 'stopped' && canSee(again, studentId, context.capability)) {
            return { kind: 'stopped', body: toStopped(again) }
          }
          return { kind: 'failed' }
        }
        if (context.pageId) repo.setPageTrack(found.session.id, noteClose(found.session.pageTrack, context.pageId))
        return {
          kind: 'stopped',
          body: { id: found.session.id, mode: found.session.mode, status: 'stopped' as const, elapsedSeconds },
        }
      })
      if (outcome.kind === 'kept') return outcome.body
      if (outcome.kind === 'failed') throw new Error('focus session stop did not persist')
      if (outcome.kind === 'missing') {
        if (outcome.recorded === 'rate_limited' || outcome.recorded === 'over_capacity') {
          throw new FocusSessionError(outcome.recorded)
        }
        throw new FocusSessionError('not_found')
      }
      return outcome.body
    },

    continueFocusSession(id, context = {}) {
      const now = context.now ?? new Date()
      const studentId = context.studentId ?? null
      const session = repo.transaction(() => {
        const found = findSession(repo, id).session
        if (!found || !canSee(found, studentId, context.capability)) return null
        if (context.pageId && closeIsFromOlderPage(found.pageTrack, context.pageId)) return found
        if (context.pageId && pageAlreadyClosed(found.pageTrack, context.pageId)) return found
        if (found.status === 'stopped' && !canReopen(found, now, context.durationSeconds)) return found
        const plan = acceptedPlan(found.durationSeconds, context.durationSeconds)
        if (context.pageId) {
          repo.setPageTrack(found.id, noteContinue(found.pageTrack, context.pageId, context.previousPageId))
        }
        if (repo.markContinued(found.id, plan) === 0) return found
        return repo.findById(found.id) ?? found
      })
      if (!session || !canSee(session, studentId, context.capability)) {
        throw new FocusSessionError('not_found')
      }
      if (session.status === 'stopped') throw new FocusSessionError('already_stopped')
      return toRunning(session, null)
    },

    getFocusSession(id, context = {}) {
      const now = context.now ?? new Date()
      const found = findSession(repo, id).session
      if (!found || !canSee(found, context.studentId ?? null, context.capability)) {
        throw new FocusSessionError('not_found')
      }
      const session = persistAbandonedIfUnrecoverable(repo, found, now)
      return {
        id: session.id,
        mode: session.mode,
        durationSeconds: session.durationSeconds,
        startedAt: session.startedAt,
        status: session.status,
        remainingSeconds: remainingSeconds(session, now),
      }
    },

    listFocusSessions(range, studentId, now = new Date()) {
      const cutoff = new Date(now.getTime() - (range === 'week' ? WEEK_MS : MONTH_MS)).toISOString()
      return repo
        .listByStudentSince(studentId, cutoff)
        .map((session) => persistAbandonedIfUnrecoverable(repo, session, now))
        .sort((a, b) => b.startedAt.localeCompare(a.startedAt) || a.id.localeCompare(b.id))
        .map((session) => toHistory(session, now))
    },
  }
}

/** Every focus session this student owns, with elapsed time filled in for a running row. */
export function listOwnedFocusHistory(
  repo: FocusSessionRepository,
  studentId: string,
  now = new Date(),
): FocusSessionHistoryItem[] {
  return repo
    .listByStudent(studentId)
    .map((session) => persistAbandonedIfUnrecoverable(repo, session, now))
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt) || a.id.localeCompare(b.id))
    .map((session) => toHistory(session, now))
}

/**
 * Close a running row only once it is past the timer maximum plus a grace period.
 * Anything shorter stays running: the stored length does not include +5 minutes
 * until the client stops or continues. A stop that wins the race is left as it is.
 */
function persistAbandonedIfUnrecoverable(
  repo: FocusSessionRepository,
  session: FocusSessionRow,
  now: Date,
): FocusSessionRow {
  if (session.status !== 'running') return session
  const startedMs = Date.parse(session.startedAt)
  if (!Number.isFinite(startedMs)) return session
  if (now.getTime() <= startedMs + MAX_DURATION_SECONDS * 1000 + ABANDON_GRACE_MS) return session
  return repo.transaction(() => {
    const current = repo.findById(session.id)
    if (!current || current.status !== 'running') return current ?? session
    const elapsed = current.durationSeconds
    const changes = repo.markStopped(current.id, now.toISOString(), elapsed, current.durationSeconds, 'abandoned')
    if (changes === 0) return repo.findById(current.id) ?? current
    return (
      repo.findById(current.id) ?? {
        ...current,
        status: 'stopped',
        stoppedAt: now.toISOString(),
        elapsedSeconds: elapsed,
        stopReason: 'abandoned',
      }
    )
  })
}

function resumeOrRefuse(
  existing: FocusSessionRow,
  studentId: string | null,
  capability: string | null,
): { session: FocusSessionRow } | { missing: true } | { stopped: true } {
  if (!canSee(existing, studentId, capability ?? undefined)) return { missing: true }
  if (existing.status === 'stopped') return { stopped: true }
  return { session: existing }
}

/**
 * Store this capability's pre-create stop until it expires.
 * A different capability is never removed to make room for another. Past the
 * insert budget, or when too many ids already have a cancellation, the stop is
 * refused instead of being answered as a normal unknown id.
 */
function rememberCancellation(
  repo: FocusSessionRepository,
  limits: CancellationLimits,
  id: string,
  capability: string,
  now: Date,
): 'stored' | 'rate_limited' | 'over_capacity' {
  const nowIso = now.toISOString()
  const hash = hashCapability(capability)
  const expiresAt = new Date(now.getTime() + limits.tombstoneTtlMs).toISOString()
  if (repo.touchCancellation(id, hash, expiresAt)) return 'stored'
  if (!repo.hasLiveCancellation(id, nowIso) && repo.countCancellationIds(nowIso) >= limits.maxTombstones) {
    return 'over_capacity'
  }
  const since = new Date(now.getTime() - limits.cancellationWindowMs).toISOString()
  if (repo.countRecentCancellationInserts(since) >= limits.maxCancellationInsertsPerWindow) {
    return 'rate_limited'
  }
  const row: FocusCancellationRow = {
    sessionId: id,
    capabilityHash: hash,
    expiresAt,
    createdAt: nowIso,
  }
  try {
    repo.insertCancellation(row)
  } catch (error) {
    if (!(error instanceof UniqueConstraintError)) throw error
  }
  return 'stored'
}

function findSession(repo: FocusSessionRepository, id: string): { session: FocusSessionRow | null; key: string } {
  const direct = repo.findById(id)
  if (direct) return { session: direct, key: direct.id }
  const normalized = clientId(id)
  if (normalized && normalized !== id) {
    const folded = repo.findById(normalized)
    if (folded) return { session: folded, key: folded.id }
    return { session: null, key: normalized }
  }
  return { session: null, key: normalized ?? id }
}

function canSee(session: FocusSessionRow, studentId: string | null, capability: string | undefined): boolean {
  if (session.studentId !== null && session.studentId !== studentId) return false
  if (session.capabilityHash === null) return true
  if (!capability || !isCapability(capability)) return false
  return hashesMatch(session.capabilityHash, hashCapability(capability))
}

function resolveCredentials(context: FocusSessionContext): { id: string; capability: string | null } {
  const hasId = context.id !== undefined
  const hasCapability = context.capability !== undefined
  if (hasId !== hasCapability) throw new FocusSessionError('invalid_credentials')
  if (!hasId || context.id === undefined || context.capability === undefined) {
    return { id: randomUUID(), capability: null }
  }
  const id = clientId(context.id)
  if (id === null || !isCapability(context.capability)) throw new FocusSessionError('invalid_credentials')
  return { id, capability: context.capability }
}

function resolveMode(mode: FocusSessionMode | undefined): FocusSessionMode {
  if (mode === undefined) return 'work'
  if (!isFocusSessionMode(mode)) throw new FocusSessionError('invalid_mode')
  return mode
}

function toRunning(session: FocusSessionRow, capability: string | null): RunningFocusSession {
  const running: RunningFocusSession = {
    id: session.id,
    mode: session.mode,
    durationSeconds: session.durationSeconds,
    startedAt: session.startedAt,
    status: 'running',
  }
  if (session.resumeGeneration > 0) running.resumeGeneration = session.resumeGeneration
  if (capability) running.capability = capability
  if (session.moduleId) running.moduleId = session.moduleId
  if (session.taskId) running.taskId = session.taskId
  return running
}

function toStopped(session: FocusSessionRow): StoppedFocusSession {
  return {
    id: session.id,
    mode: session.mode,
    status: 'stopped',
    elapsedSeconds: session.elapsedSeconds ?? 0,
  }
}

function toHistory(session: FocusSessionRow, now: Date): FocusSessionHistoryItem {
  const item: FocusSessionHistoryItem = {
    id: session.id,
    mode: session.mode,
    durationSeconds: session.durationSeconds,
    elapsedSeconds: reportedElapsedSeconds(session, now),
    startedAt: session.startedAt,
    stoppedAt: session.stoppedAt,
    status: session.status,
  }
  if (session.moduleId) item.moduleId = session.moduleId
  if (session.taskId) item.taskId = session.taskId
  return item
}

/**
 * A running row is still running. The time shown for it stops at the stored
 * plan, which is the only length the server knows until the client says otherwise.
 * A stopped row keeps the time already recorded, including a leave that was shorter.
 */
function reportedElapsedSeconds(session: FocusSessionRow, now: Date): number {
  if (session.status === 'stopped') return session.elapsedSeconds ?? 0
  return cappedElapsedSeconds(session.startedAt, now, session.durationSeconds)
}

function clientId(id: string): string | null {
  const normalized = id.trim().toLowerCase()
  if (!UUID_V4.test(normalized)) return null
  return normalized
}

function isUuid(id: string): boolean {
  return clientId(id) === id
}

function isCapability(value: string): boolean {
  return CAPABILITY.test(value)
}

function hashCapability(capability: string): string {
  return createHash('sha256').update(capability).digest('hex')
}

function hashesMatch(stored: string, provided: string): boolean {
  const left = Buffer.from(stored)
  const right = Buffer.from(provided)
  if (left.length !== right.length) return false
  return timingSafeEqual(left, right)
}

function isValidDuration(value: number): boolean {
  return Number.isInteger(value) && value >= MIN_DURATION_SECONDS && value <= MAX_DURATION_SECONDS
}

/** Whole seconds fully elapsed. The last partial second is still remaining. */
function elapsedWholeSeconds(startedAt: string, now: Date): number {
  const elapsedMs = now.getTime() - Date.parse(startedAt)
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return 0
  return Math.floor(elapsedMs / 1000)
}

/**
 * The length to store, and the seconds to record, when a session stops.
 * Round counts a second once half of it has elapsed, so a stop within the
 * last half-second of the plan still records that second.
 * An extend is accepted when it is a whole number of seconds, at least the
 * original length, and no more than the timer maximum. A longer claim is
 * clamped to that maximum.
 * A leave time is used only when it falls on or after the start and on or
 * before the server clock. Credit is the shorter of that leave, the clock,
 * and the planned length, so a closed tab is not saved as the whole plan
 * and a leave time cannot add time that has not passed.
 */
function stopTimes(
  original: number,
  claimed: number | undefined,
  startedAt: string,
  now: Date,
  leftAt?: Date,
): { durationSeconds: number; elapsedSeconds: number } {
  const startedMs = Date.parse(startedAt)
  const nowMs = now.getTime()
  const realMs = Number.isFinite(startedMs) ? Math.max(0, nowMs - startedMs) : 0
  let creditMs = realMs
  if (leftAt && Number.isFinite(startedMs)) {
    const leaveMs = leftAt.getTime()
    if (Number.isFinite(leaveMs) && leaveMs >= startedMs && leaveMs <= nowMs) creditMs = leaveMs - startedMs
  }
  const rounded = Math.round(creditMs / 1000)
  const realRounded = Math.round(realMs / 1000)
  const credited = Math.min(rounded, realRounded)
  const plan = acceptedPlan(original, claimed)
  // Keep the extended plan once the tab has passed the original length.
  // Shrinking the stored length down to the elapsed time makes a later reload
  // look like the session already finished.
  const durationSeconds = credited > original ? plan : original
  const elapsedSeconds = Math.min(credited, durationSeconds)
  return { durationSeconds, elapsedSeconds }
}

function acceptedPlan(original: number, claimed: number | undefined): number {
  if (claimed === undefined || !Number.isInteger(claimed) || claimed < original) return original
  return Math.min(claimed, MAX_DURATION_SECONDS)
}

type PageTrack = { active: string | null; older: string[]; closed: string[] }

const PAGE_IDS_KEPT = 8

function emptyTrack(): PageTrack {
  return { active: null, older: [], closed: [] }
}

function readTrack(raw: string | null): PageTrack {
  if (!raw) return emptyTrack()
  try {
    const parsed = JSON.parse(raw) as Partial<PageTrack>
    const ids = (value: unknown) =>
      Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string').slice(-PAGE_IDS_KEPT) : []
    return {
      active: typeof parsed.active === 'string' ? parsed.active : null,
      older: ids(parsed.older),
      closed: ids(parsed.closed),
    }
  } catch {
    return emptyTrack()
  }
}

function writeTrack(track: PageTrack): string {
  return JSON.stringify({
    active: track.active,
    older: track.older.slice(-PAGE_IDS_KEPT),
    closed: track.closed.slice(-PAGE_IDS_KEPT),
  })
}

function pushPage(list: string[], pageId: string): string[] {
  return [...list.filter((item) => item !== pageId), pageId].slice(-PAGE_IDS_KEPT)
}

function noteContinue(raw: string | null, pageId: string, previousPageId?: string): string {
  const track = readTrack(raw)
  let older = track.older.filter((item) => item !== pageId)
  if (previousPageId && previousPageId !== pageId) older = pushPage(older, previousPageId)
  if (track.active && track.active !== pageId) older = pushPage(older, track.active)
  return writeTrack({ active: pageId, older, closed: track.closed })
}

function noteClose(raw: string | null, pageId: string): string {
  const track = readTrack(raw)
  return writeTrack({
    active: track.active === pageId ? null : track.active,
    older: track.older,
    closed: pushPage(track.closed, pageId),
  })
}

function pageAlreadyClosed(raw: string | null, pageId: string): boolean {
  return readTrack(raw).closed.includes(pageId)
}

function closeIsFromOlderPage(raw: string | null, pageId: string): boolean {
  return readTrack(raw).older.includes(pageId)
}

/**
 * A leave-stop from an older page load is ignored. A close from the current
 * page, or from a page that has not continued yet, always wins.
 * Without a page id, an older resume generation is the fallback.
 * A Stop-button stop is never stale.
 */
function leaveStopIsStale(session: FocusSessionRow, context: FocusSessionContext): boolean {
  if (context.pageId) return closeIsFromOlderPage(session.pageTrack, context.pageId)
  const generation =
    typeof context.resumeGeneration === 'number' && Number.isInteger(context.resumeGeneration) && context.resumeGeneration >= 0
      ? context.resumeGeneration
      : 0
  return generation < session.resumeGeneration
}

function canReopen(session: FocusSessionRow, now: Date, claimed: number | undefined): boolean {
  if (session.status !== 'stopped' || session.stopReason !== 'leave' || session.stoppedAt === null) return false
  const stoppedMs = Date.parse(session.stoppedAt)
  if (!Number.isFinite(stoppedMs) || now.getTime() - stoppedMs > RELOAD_REOPEN_MS) return false
  const plan = acceptedPlan(session.durationSeconds, claimed)
  if ((session.elapsedSeconds ?? 0) >= plan) return false
  const startedMs = Date.parse(session.startedAt)
  if (!Number.isFinite(startedMs)) return false
  return now.getTime() < startedMs + plan * 1000
}

/** Never store or show more focused time than the session was planned to last. */
function cappedElapsedSeconds(startedAt: string, now: Date, durationSeconds: number): number {
  const elapsedMs = now.getTime() - Date.parse(startedAt)
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return 0
  const rounded = Math.round(elapsedMs / 1000)
  if (!Number.isFinite(durationSeconds) || durationSeconds < 0) return rounded
  return Math.min(rounded, durationSeconds)
}

function remainingSeconds(session: FocusSessionRow, now: Date): number {
  if (session.status === 'stopped') return 0
  const left = session.durationSeconds - elapsedWholeSeconds(session.startedAt, now)
  return left > 0 ? left : 0
}
