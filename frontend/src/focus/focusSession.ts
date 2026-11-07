export type SessionMode = 'work' | 'pause'

export type HistoryRange = 'week' | 'month'

export type FocusSession = {
  id: string
  durationSeconds?: number
  startedAt?: string
  status?: string
  remainingSeconds?: number
  elapsedSeconds?: number
}

export type ListedFocusSession = {
  id: string
  mode: SessionMode
  durationSeconds: number
  elapsedSeconds: number
  startedAt: string
  stoppedAt: string | null
  status: string
}

function requestSignal(parent?: AbortSignal) {
  const timeout = AbortSignal.timeout(4000)
  if (!parent) return timeout
  if (typeof AbortSignal.any === 'function') return AbortSignal.any([parent, timeout])
  return parent
}

async function request(path: string, init: RequestInit = {}): Promise<FocusSession> {
  const response = await fetch(path, {
    ...init,
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    },
    signal: requestSignal(init.signal ?? undefined),
  })
  if (!response.ok) throw new Error(`Session request failed (${response.status})`)
  let body: unknown
  try {
    body = await response.json()
  } catch {
    throw new Error('Session response was not JSON')
  }
  if (!body || typeof body !== 'object' || typeof (body as { id?: unknown }).id !== 'string') {
    throw new Error('Session response did not include an id')
  }
  return body as FocusSession
}

export function startFocusSession(
  durationSeconds: number,
  signal?: AbortSignal,
  mode: SessionMode = 'work',
) {
  return request('/api/focus-sessions', {
    method: 'POST',
    body: JSON.stringify({ durationSeconds, mode }),
    signal,
  })
}

export function stopFocusSession(id: string, signal?: AbortSignal) {
  return request(`/api/focus-sessions/${encodeURIComponent(id)}/stop`, {
    method: 'POST',
    keepalive: true,
    signal,
  })
}

export function readFocusSession(id: string, signal?: AbortSignal) {
  return request(`/api/focus-sessions/${encodeURIComponent(id)}`, { signal })
}

/**
 * Saved history for a signed-in student.
 * `week` is the last 7 days and `month` is the last 30 days.
 * An anonymous caller gets an empty list. Any other failure throws so the
 * page can keep a visit-local timelapse.
 */
export async function listFocusSessions(range: HistoryRange, signal?: AbortSignal): Promise<ListedFocusSession[]> {
  const response = await fetch(`/api/focus-sessions?range=${range}`, {
    method: 'GET',
    credentials: 'include',
    headers: { Accept: 'application/json' },
    signal: requestSignal(signal),
  })
  if (!response.ok) throw new Error(`Session list failed (${response.status})`)
  let body: unknown
  try {
    body = await response.json()
  } catch {
    throw new Error('Session list was not JSON')
  }
  const sessions = parseListedSessions(body)
  if (!sessions) throw new Error('Session list did not include sessions')
  return sessions
}

export function parseListedSessions(body: unknown): ListedFocusSession[] | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null
  const sessions = (body as { sessions?: unknown }).sessions
  if (!Array.isArray(sessions)) return null
  const parsed: ListedFocusSession[] = []
  for (const row of sessions) {
    const session = parseListedSession(row)
    if (session) parsed.push(session)
  }
  return parsed
}

function parseListedSession(row: unknown): ListedFocusSession | null {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return null
  const record = row as Record<string, unknown>
  if (typeof record.id !== 'string' || record.id.length === 0) return null
  if (typeof record.startedAt !== 'string' || record.startedAt.length === 0) return null
  const mode = readMode(record.mode)
  if (!mode) return null
  const durationSeconds = readSeconds(record.durationSeconds)
  const elapsedSeconds = readSeconds(record.elapsedSeconds)
  if (durationSeconds === null || elapsedSeconds === null) return null
  if (record.stoppedAt != null && typeof record.stoppedAt !== 'string') return null
  const status = typeof record.status === 'string' && record.status.length > 0 ? record.status : 'stopped'
  return {
    id: record.id,
    mode,
    durationSeconds,
    elapsedSeconds,
    startedAt: record.startedAt,
    stoppedAt: typeof record.stoppedAt === 'string' ? record.stoppedAt : null,
    status,
  }
}

function readMode(value: unknown): SessionMode | null {
  if (value == null) return 'work'
  if (value === 'work' || value === 'pause') return value
  return null
}

function readSeconds(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null
  return value
}
