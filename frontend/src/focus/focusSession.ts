export type FocusSession = {
  id: string
  durationSeconds?: number
  startedAt?: string
  status?: string
  remainingSeconds?: number
  elapsedSeconds?: number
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

export function startFocusSession(durationSeconds: number, signal?: AbortSignal) {
  return request('/api/focus-sessions', {
    method: 'POST',
    body: JSON.stringify({ durationSeconds }),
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
