import {
  listFocusSessions,
  type HistoryRange,
  type ListedFocusSession,
  type SessionMode,
} from './focusSession'

export type { HistoryRange, ListedFocusSession, SessionMode }

export type TimerPhase = 'idle' | 'running' | 'paused' | 'finished'

export type HistoryReason = 'empty' | 'unavailable'

export type FocusHistoryView = {
  range: HistoryRange
  source: 'server' | 'visit'
  reason?: HistoryReason
  pending: boolean
  sessions: ListedFocusSession[]
}

const RANGE_MS: Record<HistoryRange, number> = {
  week: 7 * 24 * 60 * 60 * 1000,
  month: 30 * 24 * 60 * 60 * 1000,
}

type VisitSession = ListedFocusSession & {
  localKey: string
  serverId: string | null
}

const visits = new Map<string, VisitSession>()
const pendingServerIds = new Map<string, string>()
const listeners = new Set<() => void>()

/**
 * Work or Pause can change only when the timer is idle or finished.
 * A running countdown, and a run stopped with time still left, keep the mode
 * they started with so the session is not split.
 */
export function canChooseSessionMode(phase: TimerPhase) {
  return phase === 'idle' || phase === 'finished'
}

export function commitVisitSession(input: {
  localKey: string
  serverId: string | null
  mode: SessionMode
  durationSeconds: number
  elapsedSeconds: number
  startedAt: string
  stoppedAt: string
  status?: string
}) {
  const serverId = input.serverId ?? pendingServerIds.get(input.localKey) ?? null
  pendingServerIds.delete(input.localKey)
  visits.set(input.localKey, {
    localKey: input.localKey,
    serverId,
    id: serverId ?? input.localKey,
    mode: input.mode,
    durationSeconds: input.durationSeconds,
    elapsedSeconds: input.elapsedSeconds,
    startedAt: input.startedAt,
    stoppedAt: input.stoppedAt,
    status: input.status ?? 'stopped',
  })
  emit()
}

export function attachVisitServerId(localKey: string, serverId: string) {
  pendingServerIds.set(localKey, serverId)
  const row = visits.get(localKey)
  if (!row || row.serverId === serverId) return
  visits.set(localKey, { ...row, serverId, id: serverId })
  emit()
}

export function subscribeVisitHistory(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function resetVisitHistory() {
  visits.clear()
  pendingServerIds.clear()
}

/** Time already counted. A running row uses elapsed-so-far, not the full set length. */
export function sessionSpan(session: Pick<ListedFocusSession, 'elapsedSeconds'>) {
  return Math.max(0, session.elapsedSeconds)
}

export function formatSpan(totalSeconds: number) {
  const safe = Math.max(0, Math.round(totalSeconds))
  const hours = Math.floor(safe / 3600)
  const minutes = Math.floor((safe % 3600) / 60)
  const seconds = safe % 60
  if (hours > 0 && minutes > 0) return `${hours} hr ${minutes} min`
  if (hours > 0) return hours === 1 ? '1 hr' : `${hours} hr`
  if (minutes > 0 && seconds > 0) return `${minutes} min ${seconds} sec`
  if (minutes > 0) return minutes === 1 ? '1 min' : `${minutes} min`
  return seconds === 1 ? '1 sec' : `${seconds} sec`
}

export function summarizeSessions(sessions: ListedFocusSession[]) {
  if (sessions.length === 0) return 'No sessions yet'
  const total = sessions.reduce((sum, session) => sum + sessionSpan(session), 0)
  const noun = sessions.length === 1 ? 'session' : 'sessions'
  return `${sessions.length} ${noun} · ${formatSpan(total)}`
}

export function formatWhen(startedAt: string, stoppedAt: string | null) {
  const start = new Date(startedAt)
  if (Number.isNaN(start.getTime())) return 'Time unavailable'
  const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })
  const day = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' })
  const startText = `${day.format(start)}, ${time.format(start)}`
  if (!stoppedAt) return startText
  const stop = new Date(stoppedAt)
  if (Number.isNaN(stop.getTime())) return startText
  if (start.toDateString() === stop.toDateString()) return `${startText}–${time.format(stop)}`
  return `${startText} – ${day.format(stop)}, ${time.format(stop)}`
}

export function historyNote(view: FocusHistoryView) {
  if (view.pending || view.source === 'server') return ''
  const span = view.range === 'week' ? 'past week' : 'past month'
  if (view.sessions.length === 0) {
    const reason = view.reason === 'unavailable' ? 'did not answer' : 'was empty'
    return `The ${span} list ${reason}. Timers you finish on this page show up here.`
  }
  if (view.reason === 'unavailable') {
    return `Timers from this visit. The ${span} list did not answer.`
  }
  return `Timers from this visit. The ${span} list was empty.`
}

export function localHistory(range: HistoryRange, now = Date.now()): FocusHistoryView {
  return {
    range,
    source: 'visit',
    pending: true,
    sessions: visitInRange(range, now),
  }
}

export async function loadFocusHistory(
  range: HistoryRange,
  signal?: AbortSignal,
  now = Date.now(),
): Promise<FocusHistoryView> {
  try {
    const listed = await listFocusSessions(range, signal)
    if (signal?.aborted) throw abortError()
    if (listed.length > 0) {
      return {
        range,
        source: 'server',
        pending: false,
        sessions: mergeServer(listed, range, now),
      }
    }
    return {
      range,
      source: 'visit',
      reason: 'empty',
      pending: false,
      sessions: visitInRange(range, now),
    }
  } catch (error) {
    if (isAbort(error)) throw error
    return {
      range,
      source: 'visit',
      reason: 'unavailable',
      pending: false,
      sessions: visitInRange(range, now),
    }
  }
}

function mergeServer(listed: ListedFocusSession[], range: HistoryRange, now: number) {
  const seen = new Set(listed.map((session) => session.id))
  const extra = rowsInRange(range, now)
    .filter((session) => {
      if (session.serverId && seen.has(session.serverId)) return false
      return !seen.has(session.localKey)
    })
    .map(toListed)
  return [...listed, ...extra].sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt))
}

function visitInRange(range: HistoryRange, now: number) {
  return rowsInRange(range, now).map(toListed)
}

function rowsInRange(range: HistoryRange, now: number) {
  return [...visits.values()]
    .filter((session) => inRange(session.startedAt, range, now))
    .sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt))
}

function toListed(session: VisitSession): ListedFocusSession {
  return {
    id: session.serverId ?? session.localKey,
    mode: session.mode,
    durationSeconds: session.durationSeconds,
    elapsedSeconds: session.elapsedSeconds,
    startedAt: session.startedAt,
    stoppedAt: session.stoppedAt,
    status: session.status,
  }
}

export function inRange(startedAt: string, range: HistoryRange, now: number) {
  const started = Date.parse(startedAt)
  if (Number.isNaN(started)) return false
  const latest = now + 5_000
  return started >= now - RANGE_MS[range] && started <= latest
}

function emit() {
  for (const listener of listeners) listener()
}

function abortError() {
  return new DOMException('The operation was aborted.', 'AbortError')
}

function isAbort(error: unknown) {
  return error instanceof DOMException && error.name === 'AbortError'
}
