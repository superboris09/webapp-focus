import { afterEach, describe, expect, it, vi } from 'vitest'
import { stopFocusSession } from './focusSession'
import {
  abandonedRuns,
  clearTabRun,
  failureKeepsCountdown,
  holdRunLock,
  loadWasReload,
  noteOtherNavigation,
  noteReload,
  POMODORO_STALE_MS,
  pomodoroLockName,
  readTabRun,
  releaseRunLock,
  reloadWasRequested,
  resetLeaveForTests,
  shouldKeepSessionOnHide,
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

  it('stops a session whose tab has been gone, and keeps a fresh one', async () => {
    const local = memory()
    const now = Date.now()
    const finished = {
      ...run('gone-tab', now - 120_000),
      deadlineMs: now - 30_000,
    }
    const stillGoing = {
      ...run('still-tab', now - 21_000),
      id: '33333333-3333-4333-8333-333333333333',
      deadlineMs: now + 25 * 60 * 1000,
      durationSeconds: 25 * 60,
    }
    const mine = {
      ...run('live-tab', now - 120_000),
      id: '22222222-2222-4222-8222-222222222222',
      deadlineMs: now - 30_000,
    }
    writeTabRun(memory(), local, finished)
    writeTabRun(memory(), local, stillGoing)
    writeTabRun(memory(), local, mine)
    const stale = await abandonedRuns(local, 'live-tab', now, null)
    expect(stale.map((item) => item.id)).toEqual([finished.id])
    expect(failureKeepsCountdown(401)).toBe(true)
    expect(failureKeepsCountdown(null)).toBe(true)
    expect(failureKeepsCountdown(404)).toBe(false)
    expect(failureKeepsCountdown(409)).toBe(false)
    expect(failureKeepsCountdown(500)).toBe(true)
  })

  it('does not stop a live timer in another tab while that tab holds the lock', async () => {
    const local = memory()
    const now = Date.now()
    const live = {
      ...run('tab-a', now - 21_000),
      deadlineMs: now + 25 * 60 * 1000,
      durationSeconds: 25 * 60,
    }
    writeTabRun(memory(), local, live)
    const held = new Set([pomodoroLockName(live.id)])
    const locks = {
      async query() {
        return { held: [...held].map((name) => ({ name })) }
      },
    }
    expect(await abandonedRuns(local, 'tab-b', now, locks)).toEqual([])
    held.clear()
    // The lock drops for a moment when the owning tab reloads. The countdown
    // has not ended, so the other tab must not stop it.
    expect(await abandonedRuns(local, 'tab-b', now, locks)).toEqual([])
    const afterDeadline = live.deadlineMs + POMODORO_STALE_MS + 1
    expect((await abandonedRuns(local, 'tab-b', afterDeadline, locks)).map((item) => item.id)).toEqual([live.id])
  })

  it('keeps a timer on reload and stops it when the tab is closed', () => {
    expect(loadWasReload('reload')).toBe(true)
    expect(loadWasReload('navigate')).toBe(false)
    expect(loadWasReload(undefined)).toBe(false)
    expect(
      shouldKeepSessionOnHide({ persisted: false, reloadRequested: true, visibility: 'hidden' }),
    ).toBe(true)
    expect(
      shouldKeepSessionOnHide({ persisted: false, reloadRequested: false, visibility: 'visible' }),
    ).toBe(true)
    expect(
      shouldKeepSessionOnHide({ persisted: true, reloadRequested: false, visibility: 'hidden' }),
    ).toBe(true)
    expect(
      shouldKeepSessionOnHide({ persisted: false, reloadRequested: false, visibility: 'hidden' }),
    ).toBe(false)
  })

  it('holds one lock for a run until that run is released', async () => {
    const requested: string[] = []
    let finished = false
    const locks = {
      request(name: string, callback: () => Promise<unknown>) {
        requested.push(name)
        return callback().then(() => {
          finished = true
        })
      },
      async query() {
        return { held: [] }
      },
    }
    holdRunLock('run-1', locks)
    holdRunLock('run-1', locks)
    expect(requested).toEqual([pomodoroLockName('run-1')])
    expect(finished).toBe(false)
    releaseRunLock('run-1')
    await Promise.resolve()
    expect(finished).toBe(true)
    holdRunLock('run-1', locks)
    expect(requested).toEqual([pomodoroLockName('run-1'), pomodoroLockName('run-1')])
    releaseRunLock('run-1')
    await Promise.resolve()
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
