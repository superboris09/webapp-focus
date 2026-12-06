import { afterEach, describe, expect, it, vi } from 'vitest'
import { stopFocusSession } from './focusSession'
import {
  abandonedRuns,
  clearTabRun,
  failureKeepsCountdown,
  noteOtherNavigation,
  noteReload,
  readTabRun,
  reloadWasRequested,
  resetLeaveForTests,
  tabId,
  writeTabRun,
  type PersistedRun,
} from './runResume'

function memory() {
  const dump = new Map<string, string>()
  return {
    dump,
    getItem(key: string) {
      return dump.has(key) ? dump.get(key) ?? null : null
    },
    setItem(key: string, value: string) {
      dump.set(key, value)
    },
    removeItem(key: string) {
      dump.delete(key)
    },
  }
}

const run = (tab: string, updatedAt: number): PersistedRun => ({
  tabId: tab,
  id: '11111111-1111-4111-8111-111111111111',
  capability: 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQ',
  mode: 'work',
  durationSeconds: 60,
  localKey: 'local-1',
  startedAt: '2026-12-06T12:00:00.000Z',
  deadlineMs: updatedAt + 60_000,
  updatedAt,
})

afterEach(() => {
  resetLeaveForTests()
  vi.unstubAllGlobals()
})

describe('pomodoro reload', () => {
  it('keeps a running session across a reload and drops it when the tab leaves', () => {
    const session = memory()
    const local = memory()
    const tab = tabId(session)
    writeTabRun(session, local, run(tab, 1_000))
    expect(readTabRun(session)?.id).toBe(run(tab, 1_000).id)
    expect(tabId(session)).toBe(tab)

    noteReload()
    expect(reloadWasRequested()).toBe(true)
    expect(readTabRun(session)?.capability).toBe(run(tab, 1_000).capability)

    noteOtherNavigation()
    expect(reloadWasRequested()).toBe(false)
    clearTabRun(session, local, tab)
    expect(readTabRun(session)).toBeNull()
    expect(local.dump.size).toBe(0)
  })

  it('stops a session whose tab has been gone, and keeps a fresh one', () => {
    const local = memory()
    const now = Date.now()
    writeTabRun(memory(), local, run('other-tab', now - 30_000))
    writeTabRun(memory(), local, { ...run('live-tab', now - 1_000), id: '22222222-2222-4222-8222-222222222222' })
    const stale = abandonedRuns(local, 'live-tab', now)
    expect(stale.map((item) => item.tabId)).toEqual(['other-tab'])
    expect(failureKeepsCountdown(401)).toBe(true)
    expect(failureKeepsCountdown(null)).toBe(true)
    expect(failureKeepsCountdown(404)).toBe(false)
    expect(failureKeepsCountdown(409)).toBe(false)
    expect(failureKeepsCountdown(500)).toBe(true)
  })

  it('sends a keepalive stop and does not treat a 401 as success or logout', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: 'x' }), { status: 401 }))
    vi.stubGlobal('fetch', fetchMock)
    const { stopKeepalive } = await import('./runResume')
    stopKeepalive(run('tab', 1))
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/focus-sessions/11111111-1111-4111-8111-111111111111/stop',
      expect.objectContaining({ method: 'POST', keepalive: true, credentials: 'include' }),
    )
    await expect(stopFocusSession('11111111-1111-4111-8111-111111111111')).rejects.toMatchObject({ status: 401 })
  })

  it('ignores a stored run that is not a session', () => {
    const session = memory()
    session.setItem('focus.liveRun', '{"phase":"running"}')
    expect(readTabRun(session)).toBeNull()
  })
})
