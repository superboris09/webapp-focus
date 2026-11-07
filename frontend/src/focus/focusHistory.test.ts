import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  attachVisitServerId,
  canChooseSessionMode,
  commitVisitSession,
  formatSpan,
  historyNote,
  inRange,
  loadFocusHistory,
  resetVisitHistory,
  sessionSpan,
  summarizeSessions,
} from './focusHistory'

const now = Date.parse('2026-11-07T15:00:00.000Z')
const day = 24 * 60 * 60 * 1000

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function mockFetch(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  vi.stubGlobal('fetch', vi.fn((url: unknown, init?: RequestInit) => handler(String(url), init)))
}

function visit(localKey: string, startedAt: string, extra?: { serverId?: string | null; mode?: 'work' | 'pause'; elapsed?: number }) {
  commitVisitSession({
    localKey,
    serverId: extra?.serverId ?? null,
    mode: extra?.mode ?? 'work',
    durationSeconds: extra?.elapsed ?? 60,
    elapsedSeconds: extra?.elapsed ?? 60,
    startedAt,
    stoppedAt: new Date(Date.parse(startedAt) + 60_000).toISOString(),
  })
}

afterEach(() => {
  resetVisitHistory()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('session mode lock', () => {
  it('allows Work or Pause when the timer is idle or finished', () => {
    expect(canChooseSessionMode('idle')).toBe(true)
    expect(canChooseSessionMode('finished')).toBe(true)
    expect(canChooseSessionMode('running')).toBe(false)
    expect(canChooseSessionMode('paused')).toBe(false)
  })
})

describe('visit history windows', () => {
  it('keeps the past week to 7 days and the past month to 30 days', () => {
    expect(inRange(new Date(now - 7 * day).toISOString(), 'week', now)).toBe(true)
    expect(inRange(new Date(now - 7 * day - 1000).toISOString(), 'week', now)).toBe(false)
    expect(inRange(new Date(now - 8 * day).toISOString(), 'month', now)).toBe(true)
    expect(inRange(new Date(now - 30 * day).toISOString(), 'month', now)).toBe(true)
    expect(inRange(new Date(now - 30 * day - 1000).toISOString(), 'month', now)).toBe(false)
  })

  it('shows this visit when the saved list is empty', async () => {
    visit('recent', new Date(now - 60 * 60 * 1000).toISOString(), { mode: 'pause', elapsed: 120 })
    visit('last-week', new Date(now - 8 * day).toISOString())
    mockFetch(() => jsonResponse(200, { sessions: [] }))

    const week = await loadFocusHistory('week', undefined, now)
    const month = await loadFocusHistory('month', undefined, now)

    expect(week.source).toBe('visit')
    expect(week.reason).toBe('empty')
    expect(week.sessions.map((session) => session.id)).toEqual(['recent'])
    expect(month.sessions.map((session) => session.id)).toEqual(['last-week', 'recent'])
    const weekAgain = await loadFocusHistory('week', undefined, now)
    expect(weekAgain.sessions.map((session) => session.id)).toEqual(['recent'])
    expect(historyNote(week)).toBe('Timers from this visit. The past week list was empty.')
    expect(summarizeSessions(week.sessions)).toBe('1 session · 2 min')
  })

  it('says when a saved list is empty and this visit has nothing', async () => {
    mockFetch(() => jsonResponse(200, { sessions: [] }))

    const view = await loadFocusHistory('month', undefined, now)

    expect(view.sessions).toEqual([])
    expect(historyNote(view)).toBe('The past month list was empty. Timers you finish on this page show up here.')
  })

  it('shows this visit when the saved list does not answer', async () => {
    visit('recent', new Date(now - 1000).toISOString())
    mockFetch(() => jsonResponse(405, { error: 'method_not_allowed' }))

    const view = await loadFocusHistory('week', undefined, now)

    expect(view.source).toBe('visit')
    expect(view.reason).toBe('unavailable')
    expect(view.sessions).toHaveLength(1)
    expect(historyNote(view)).toMatch(/did not answer/)
  })

  it('uses the saved list and does not repeat a session from this visit', async () => {
    const startedAt = new Date(now - 2 * 60 * 60 * 1000).toISOString()
    visit('local-1', startedAt, { serverId: 'srv-1', elapsed: 300 })
    visit('local-only', new Date(now - 30 * 60 * 1000).toISOString(), { mode: 'pause', elapsed: 45 })
    mockFetch(() => jsonResponse(200, {
      sessions: [{
        id: 'srv-1',
        mode: 'work',
        durationSeconds: 300,
        elapsedSeconds: 300,
        startedAt,
        stoppedAt: new Date(Date.parse(startedAt) + 300_000).toISOString(),
        status: 'stopped',
      }],
    }))

    const view = await loadFocusHistory('month', undefined, now)

    expect(view.source).toBe('server')
    expect(view.sessions.map((session) => session.id)).toEqual(['srv-1', 'local-only'])
    expect(historyNote(view)).toBe('')
    expect(formatSpan(sessionSpan(view.sessions[1]))).toBe('45 sec')
    expect(sessionSpan({ elapsedSeconds: 0 })).toBe(0)
  })

  it('keeps a server id that arrives after the visit row is stored', async () => {
    attachVisitServerId('local-9', 'srv-9')
    visit('local-9', new Date(now - 1000).toISOString(), { serverId: null })
    mockFetch(() => jsonResponse(200, {
      sessions: [{
        id: 'srv-9',
        mode: 'work',
        durationSeconds: 60,
        elapsedSeconds: 60,
        startedAt: new Date(now - 1000).toISOString(),
        stoppedAt: new Date(now).toISOString(),
        status: 'stopped',
      }],
    }))

    const view = await loadFocusHistory('week', undefined, now)

    expect(view.sessions.map((session) => session.id)).toEqual(['srv-9'])
  })

  it('ignores an aborted history load', async () => {
    const controller = new AbortController()
    controller.abort()
    mockFetch((_url, init) => {
      if (init?.signal?.aborted) throw new DOMException('The operation was aborted.', 'AbortError')
      return jsonResponse(200, { sessions: [] })
    })

    await expect(loadFocusHistory('week', controller.signal, now)).rejects.toMatchObject({ name: 'AbortError' })
  })
})
