export const FOCUS_CAPABILITY_HEADER = 'Focus-Capability'

/** `status` is null when the network failed. A 401 is not a signed-out proof. */
export class SessionRequestError extends Error {
  readonly status: number | null

  constructor(status: number | null) {
    super(status === null ? 'Session request failed' : `Session request failed (${status})`)
    this.name = 'SessionRequestError'
    this.status = status
  }
}
const CAPABILITY_PATTERN = /^[A-Za-z0-9_-]{43}$/
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

/** Create may outlive the countdown. Read and stop stay short. */
const CREATE_TIMEOUT_MS = 30_000
const DEFAULT_TIMEOUT_MS = 4_000

export type SessionMode = 'work' | 'pause'

export type SessionCredentials = {
  id: string
  capability: string
}

export type HistoryRange = 'week' | 'month'

export type FocusSession = {
  id: string
  durationSeconds?: number
  startedAt?: string
  status?: string
  remainingSeconds?: number
  elapsedSeconds?: number
  resumeGeneration?: number
}

export type ListedFocusSession = {
  id: string
  mode: SessionMode
  durationSeconds: number
  elapsedSeconds: number
  startedAt: string
  stoppedAt: string | null
  status: string
  moduleId?: string | null
  taskId?: string | null
}

export function createSessionCredentials(): SessionCredentials {
  const bytes = new Uint8Array(32)
  crypto.getRandomValues(bytes)
  const id = crypto.randomUUID()
  const capability = encodeBase64Url(bytes)
  if (!UUID_V4.test(id) || !CAPABILITY_PATTERN.test(capability)) {
    throw new Error('Could not mint session credentials')
  }
  return { id, capability }
}

function requestSignal(parent: AbortSignal | undefined, timeoutMs: number) {
  const timeout = AbortSignal.timeout(timeoutMs)
  if (!parent) return timeout
  if (typeof AbortSignal.any === 'function') return AbortSignal.any([parent, timeout])
  return parent
}

async function request(path: string, init: RequestInit = {}, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<FocusSession> {
  const headers = new Headers(init.headers)
  headers.set('Accept', 'application/json')
  if (init.body !== undefined && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  let response: Response
  try {
    response = await fetch(path, {
      ...init,
      credentials: 'include',
      headers,
      signal: requestSignal(init.signal ?? undefined, timeoutMs),
    })
  } catch (error) {
    if (isAbort(error)) throw error
    throw new SessionRequestError(null)
  }
  if (!response.ok) throw new SessionRequestError(response.status)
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
  credentials?: SessionCredentials,
  link?: { moduleId: string | null; taskId: string | null },
) {
  const study =
    link && (link.moduleId || link.taskId) ? { moduleId: link.moduleId, taskId: link.taskId } : {}
  return request(
    '/api/focus-sessions',
    {
      method: 'POST',
      body: JSON.stringify({
        durationSeconds,
        mode,
        ...study,
        ...(credentials ? { id: credentials.id, capability: credentials.capability } : {}),
      }),
      signal,
    },
    CREATE_TIMEOUT_MS,
  )
}

export function stopFocusSession(
  id: string,
  signal?: AbortSignal,
  capability?: string,
  durationSeconds?: number,
  leftAt?: number,
  resumeGeneration?: number,
  pageId?: string,
) {
  const extended = Number.isInteger(durationSeconds) ? durationSeconds : undefined
  const leave = typeof leftAt === 'number' && Number.isFinite(leftAt) ? new Date(leftAt).toISOString() : undefined
  const generation =
    typeof resumeGeneration === 'number' && Number.isInteger(resumeGeneration) && resumeGeneration >= 0
      ? resumeGeneration
      : undefined
  const payload: { durationSeconds?: number; leftAt?: string; resumeGeneration?: number; pageId?: string } = {}
  if (extended !== undefined) payload.durationSeconds = extended
  if (leave !== undefined) payload.leftAt = leave
  if (generation !== undefined) payload.resumeGeneration = generation
  if (pageId) payload.pageId = pageId
  return request(`/api/focus-sessions/${encodeURIComponent(id)}/stop`, {
    method: 'POST',
    keepalive: true,
    headers: capability ? { [FOCUS_CAPABILITY_HEADER]: capability } : undefined,
    ...(Object.keys(payload).length > 0 ? { body: JSON.stringify(payload) } : {}),
    signal,
  })
}

/** Tell the server this reload is still the same timer, after a pagehide stop. */
export function continueFocusSession(
  id: string,
  capability?: string,
  durationSeconds?: number,
  pageId?: string,
  previousPageId?: string,
) {
  const extended = Number.isInteger(durationSeconds) ? durationSeconds : undefined
  const payload: { durationSeconds?: number; pageId?: string; previousPageId?: string } = {}
  if (extended !== undefined) payload.durationSeconds = extended
  if (pageId) payload.pageId = pageId
  if (previousPageId) payload.previousPageId = previousPageId
  return request(`/api/focus-sessions/${encodeURIComponent(id)}/continue`, {
    method: 'POST',
    headers: capability ? { [FOCUS_CAPABILITY_HEADER]: capability } : undefined,
    ...(Object.keys(payload).length > 0 ? { body: JSON.stringify(payload) } : {}),
  })
}

export function readFocusSession(id: string, signal?: AbortSignal, capability?: string) {
  return request(`/api/focus-sessions/${encodeURIComponent(id)}`, {
    headers: capability ? { [FOCUS_CAPABILITY_HEADER]: capability } : undefined,
    signal,
  })
}

/**
 * Saved history for a signed-in student.
 * `week` is the last 7 days and `month` is the last 30 days.
 * An anonymous caller gets an empty list. Any other failure throws so the
 * page can keep a visit-local timelapse.
 */
export async function listFocusSessions(range: HistoryRange, signal?: AbortSignal): Promise<ListedFocusSession[]> {
  let response: Response
  try {
    response = await fetch(`/api/focus-sessions?range=${range}`, {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'application/json' },
      signal: requestSignal(signal, DEFAULT_TIMEOUT_MS),
    })
  } catch (error) {
    if (isAbort(error)) throw error
    throw new SessionRequestError(null)
  }
  if (!response.ok) throw new SessionRequestError(response.status)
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
    ...(typeof record.moduleId === 'string' ? { moduleId: record.moduleId } : {}),
    ...(typeof record.taskId === 'string' ? { taskId: record.taskId } : {}),
  }
}

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}

function encodeBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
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
