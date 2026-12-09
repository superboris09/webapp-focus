import { afterEach, describe, expect, it, vi } from 'vitest'
import { stopFocusSession } from './focusSession'
import {
  abandonedRuns,
  clearLeftAt,
  MAX_STOP_ATTEMPTS,
  MAX_STORED_RUN_AGE_MS,
  clearTabRun,
  failureKeepsCountdown,
  holdRunLock,
  loadWasReload,
  noteOtherNavigation,
  noteReload,
  planStoredRun,
  POMODORO_STALE_MS,
  pomodoroLockName,
  readTabRun,
  releaseRunLock,
  reloadWasRequested,
  resetLeaveForTests,
  shouldForgetStoredRun,
  shouldKeepSessionOnHide,
  stampLeftAt,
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

  it('does not stop another tab that still holds the lock, even after it was marked left', async () => {
    const local = memory()
    const now = Date.now()
    const live = {
      ...run('tab-a', now - 60_000),
      deadlineMs: now + 25 * 60 * 1000,
      durationSeconds: 25 * 60,
      leftAt: now - POMODORO_STALE_MS - 1,
    }
    writeTabRun(memory(), local, live)
    const locks = {
      async query() {
        return { held: [{ name: pomodoroLockName(live.id) }] }
      },
    }
    expect(await abandonedRuns(local, 'tab-b', now, locks)).toEqual([])
  })

  it('a visible pagehide with no reload flag is a tab close and later stops the session', async () => {
    expect(loadWasReload('reload')).toBe(true)
    expect(loadWasReload('navigate')).toBe(false)
    expect(shouldKeepSessionOnHide({ persisted: false, reloadRequested: true })).toBe(true)
    expect(shouldKeepSessionOnHide({ persisted: true, reloadRequested: false })).toBe(true)
    // Chrome reports the page as visible for a reload button, a link, and a
    // foreground tab close. Visibility is not a reload, so the run is marked.
    expect(shouldKeepSessionOnHide({ persisted: false, reloadRequested: false })).toBe(false)

    const session = memory()
    const local = memory()
    const now = Date.now()
    const live = {
      ...run('closing-tab', now),
      deadlineMs: now + 25 * 60 * 1000,
      durationSeconds: 25 * 60,
    }
    writeTabRun(session, local, live)
    const stamped = stampLeftAt(session, local, now)
    expect(stamped?.leftAt).toBe(now)
    expect(readTabRun(session)?.id).toBe(live.id)

    const locks = {
      async query() {
        return { held: [] as { name?: string }[] }
      },
    }
    expect(await abandonedRuns(local, 'other-tab', now + 1_000, locks)).toEqual([])
    const later = now + POMODORO_STALE_MS + 1
    expect((await abandonedRuns(local, 'other-tab', later, locks)).map((item) => item.id)).toEqual([live.id])
    expect((await abandonedRuns(local, 'other-tab', later, null)).map((item) => item.id)).toEqual([live.id])
  })

  it('resumes a reload that left a stamp and stops a return that is not a reload', () => {
    const session = memory()
    const local = memory()
    const now = Date.now()
    const saved = {
      ...run('tab', now),
      deadlineMs: now + 50_000,
      leftAt: now,
    }
    writeTabRun(session, local, saved)
    expect(planStoredRun(saved, now + 10, true)).toBe('resume')
    expect(planStoredRun(saved, now + 10, false)).toBe('stop')
    const fresh = { ...saved, leftAt: undefined }
    expect(planStoredRun(fresh, now + 10, false)).toBe('resume')
    expect(planStoredRun({ ...saved, deadlineMs: now - 1 }, now, true)).toBe('stop')
    expect(planStoredRun(null, now, true)).toBe('none')
    clearLeftAt(session, local)
    expect(readTabRun(session)?.leftAt).toBeUndefined()
    expect(readTabRun(session)?.id).toBe(saved.id)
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

  it('resolves holdRunLock only once the lock is held', async () => {
    let grant: (() => Promise<unknown>) | null = null
    const locks = {
      request(_name: string, callback: () => Promise<unknown>) {
        grant = callback
        return new Promise(() => {})
      },
      async query() {
        return { held: [] }
      },
    }
    let resolved = false
    const pending = holdRunLock('run-hold', locks).then(() => {
      resolved = true
    })
    await Promise.resolve()
    expect(resolved).toBe(false)
    expect(grant).toBeTypeOf('function')
    const held = grant!()
    await Promise.resolve()
    expect(resolved).toBe(true)
    releaseRunLock('run-hold')
    await held
    await pending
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

  it('forgets a stored run after repeated misses or once it is a day old', () => {
    const now = Date.now()
    const fresh = run('tab', now)
    expect(shouldForgetStoredRun(fresh, 'running', now)).toBe(false)
    expect(shouldForgetStoredRun(fresh, 'stopped', now)).toBe(true)
    expect(shouldForgetStoredRun(fresh, 'gone', now)).toBe(true)
    expect(shouldForgetStoredRun({ ...fresh, stopAttempts: MAX_STOP_ATTEMPTS - 1 }, 'running', now)).toBe(true)
    expect(shouldForgetStoredRun({ ...fresh, stopAttempts: MAX_STOP_ATTEMPTS - 1 }, 'retry', now)).toBe(false)
    expect(shouldForgetStoredRun({ ...fresh, leftAt: now - MAX_STORED_RUN_AGE_MS - 1 }, 'running', now)).toBe(true)
  })
})
