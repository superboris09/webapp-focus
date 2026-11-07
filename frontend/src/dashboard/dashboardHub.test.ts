import { afterEach, describe, expect, it, vi } from 'vitest'
import { INTRO_GUEST_HREF, INTRO_GUEST_LABEL, INTRO_OPENING_LEAD } from '../public/introCopy'
import { documentTitle } from '../shell/documentTitle'
import {
  POMODORO_HREF,
  dashboardHeading,
  dashboardLede,
  loadDashboard,
  weekSummary,
} from './dashboardHub'

const ada = { id: 'student-1', username: 'ada', email: 'a@b.c' }

const savedSession = {
  id: 'session-1',
  mode: 'work',
  durationSeconds: 1500,
  elapsedSeconds: 1500,
  startedAt: '2026-11-07T12:00:00.000Z',
  stoppedAt: '2026-11-07T12:25:00.000Z',
  status: 'stopped',
}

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

describe('dashboard access', () => {
  it('names the dashboard and keeps the timer public', () => {
    expect(documentTitle('/dashboard')).toBe('Dashboard · Focus')
    expect(documentTitle('/timer')).toBe('Timer · Focus')
    expect(POMODORO_HREF).toBe('/timer')
  })

  it('points the intro at the dashboard and drops the account-only claim', () => {
    expect(INTRO_OPENING_LEAD).toBe('The timer is open without an account.')
    expect(INTRO_OPENING_LEAD.toLowerCase()).not.toContain('after you have an account')
    expect(INTRO_OPENING_LEAD.toLowerCase()).not.toContain('calendar')
    expect(INTRO_GUEST_HREF).toBe('/dashboard')
    expect(INTRO_GUEST_LABEL).toBe('Continue without an account')
  })
})

describe('dashboard week', () => {
  it('keeps a guest on the empty week and does not ask for sessions', async () => {
    const fetchMock = mockFetch((url) => {
      if (url === '/api/me') return jsonResponse(401, { error: 'unauthorized' })
      return jsonResponse(500, { error: 'unexpected' })
    })

    const snapshot = await loadDashboard()

    expect(snapshot.student).toBeNull()
    expect(snapshot.week).toEqual({ kind: 'guest' })
    expect(dashboardHeading(snapshot.student)).toBe('Start a session.')
    expect(dashboardLede(snapshot.student)).toBe('Pomodoro is open. An account is optional.')
    expect(weekSummary(snapshot.week)).toEqual({
      line: 'No sessions yet.',
      note: 'Sign in when you want this week kept.',
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/me',
      expect.objectContaining({ method: 'GET', credentials: 'include' }),
    )
  })

  it('greets a signed-in student and summarizes the week from the existing list', async () => {
    const fetchMock = mockFetch((url) => {
      if (url === '/api/me') return jsonResponse(200, ada)
      if (url === '/api/focus-sessions?range=week') return jsonResponse(200, { sessions: [savedSession] })
      return jsonResponse(500, { error: 'unexpected' })
    })

    const snapshot = await loadDashboard()

    expect(snapshot.student).toEqual(ada)
    expect(dashboardHeading(snapshot.student)).toBe('Hello, ada.')
    expect(dashboardLede(snapshot.student)).toBe('Pomodoro is open.')
    expect(snapshot.week.kind).toBe('ready')
    expect(weekSummary(snapshot.week).line).toBe('1 session · 25 min')
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/focus-sessions?range=week',
      expect.objectContaining({ method: 'GET', credentials: 'include' }),
    )
  })

  it('uses the same empty line when a signed-in week has no sessions', async () => {
    mockFetch((url) => {
      if (url === '/api/me') return jsonResponse(200, ada)
      if (url === '/api/focus-sessions?range=week') return jsonResponse(200, { sessions: [] })
      return jsonResponse(500, { error: 'unexpected' })
    })

    const snapshot = await loadDashboard()

    expect(snapshot.week).toEqual({ kind: 'empty' })
    expect(weekSummary(snapshot.week).line).toBe('No sessions yet.')
  })

  it('stays quiet when the week list does not answer', async () => {
    mockFetch((url) => {
      if (url === '/api/me') return jsonResponse(200, ada)
      return jsonResponse(503, { error: 'unavailable' })
    })

    const snapshot = await loadDashboard()

    expect(snapshot.student).toEqual(ada)
    expect(snapshot.week).toEqual({ kind: 'unavailable' })
    expect(weekSummary(snapshot.week)).toEqual({
      line: 'This week could not be loaded.',
      note: '',
    })
  })
})
