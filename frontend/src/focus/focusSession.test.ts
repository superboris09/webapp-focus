import { afterEach, describe, expect, it, vi } from 'vitest'
import { listFocusSessions, parseListedSessions, startFocusSession, stopFocusSession } from './focusSession'

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function mockFetch(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  const fetchMock = vi.fn((url: unknown, init?: RequestInit) => handler(String(url), init))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const listed = {
  id: 'session-1',
  mode: 'pause',
  durationSeconds: 900,
  elapsedSeconds: 600,
  startedAt: '2026-11-07T12:00:00.000Z',
  stoppedAt: '2026-11-07T12:10:00.000Z',
  status: 'stopped',
}

describe('focus session client', () => {
  it('posts duration and mode with the session cookie', async () => {
    const fetchMock = mockFetch(() => jsonResponse(201, { id: 'session-1' }))

    await startFocusSession(90, undefined, 'pause')

    expect(fetchMock).toHaveBeenCalledWith('/api/focus-sessions', expect.objectContaining({
      method: 'POST',
      credentials: 'include',
      body: JSON.stringify({ durationSeconds: 90, mode: 'pause' }),
    }))
  })

  it('sends work when a mode is not passed', async () => {
    const fetchMock = mockFetch(() => jsonResponse(201, { id: 'session-1' }))

    await startFocusSession(15)

    expect(fetchMock).toHaveBeenCalledWith('/api/focus-sessions', expect.objectContaining({
      body: JSON.stringify({ durationSeconds: 15, mode: 'work' }),
      credentials: 'include',
    }))
  })

  it('sends a client id and capability on create and stop', async () => {
    const credentials = {
      id: '11111111-1111-4111-8111-111111111111',
      capability: 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQ',
    }
    const fetchMock = mockFetch(() => jsonResponse(201, { id: credentials.id }))

    await startFocusSession(15, undefined, 'work', credentials)
    await stopFocusSession(credentials.id, undefined, credentials.capability)

    expect(fetchMock).toHaveBeenNthCalledWith(1, '/api/focus-sessions', expect.objectContaining({
      body: JSON.stringify({ durationSeconds: 15, mode: 'work', ...credentials }),
      credentials: 'include',
    }))
    const stopInit = fetchMock.mock.calls[1]?.[1] as RequestInit
    expect(new Headers(stopInit.headers).get('Focus-Capability')).toBe(credentials.capability)
  })

  it('stops a session with the session cookie', async () => {
    const fetchMock = mockFetch(() => jsonResponse(200, { id: 'session-1', status: 'stopped', elapsedSeconds: 4 }))

    await stopFocusSession('session 1')

    expect(fetchMock).toHaveBeenCalledWith('/api/focus-sessions/session%201/stop', expect.objectContaining({
      method: 'POST',
      credentials: 'include',
    }))
  })

  it('loads a week or month list with the session cookie', async () => {
    const fetchMock = mockFetch(() => jsonResponse(200, { sessions: [listed] }))

    await expect(listFocusSessions('month')).resolves.toEqual([listed])
    expect(fetchMock).toHaveBeenCalledWith('/api/focus-sessions?range=month', expect.objectContaining({
      method: 'GET',
      credentials: 'include',
    }))
  })

  it('reads a session list and skips rows that are not sessions', () => {
    expect(parseListedSessions({
      sessions: [
        { id: 4 },
        { id: 'bad-mode', mode: 'nap', durationSeconds: 1, elapsedSeconds: 1, startedAt: '2026-11-07T12:00:00.000Z' },
        { id: 'default-work', durationSeconds: 30, elapsedSeconds: 30, startedAt: '2026-11-07T12:00:00.000Z', stoppedAt: null },
        listed,
      ],
    })).toEqual([
      {
        id: 'default-work',
        mode: 'work',
        durationSeconds: 30,
        elapsedSeconds: 30,
        startedAt: '2026-11-07T12:00:00.000Z',
        stoppedAt: null,
        status: 'stopped',
      },
      listed,
    ])
    expect(parseListedSessions({ sessions: 'nope' })).toBeNull()
    expect(parseListedSessions([])).toBeNull()
  })
})
