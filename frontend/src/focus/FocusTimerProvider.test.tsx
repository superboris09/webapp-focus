// @vitest-environment jsdom
import { StrictMode, act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FocusTimerProvider, useFocusTimer } from './FocusTimerProvider'
import {
  POMODORO_STALE_MS,
  readTabRun,
  resetLeaveForTests,
  tabId,
  writeTabRun,
  type PersistedRun,
} from './runResume'

const ID = '11111111-1111-4111-8111-111111111111'
const CAPABILITY = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQ'

function Probe() {
  const timer = useFocusTimer()
  return (
    <>
      <div data-phase={timer.phase} data-remaining={String(timer.remaining)} data-duration={String(timer.duration)} />
      <button type="button" onClick={() => timer.extend(5 * 60)}>
        Extend
      </button>
      <button type="button" data-action="start" onClick={() => timer.start()}>
        Start
      </button>
    </>
  )
}

function savedRun(patch: Partial<PersistedRun> = {}): PersistedRun {
  const now = Date.now()
  return {
    tabId: tabId(sessionStorage),
    id: ID,
    capability: CAPABILITY,
    mode: 'work',
    durationSeconds: 50,
    localKey: 'local-1',
    startedAt: new Date(now).toISOString(),
    deadlineMs: now + 49_000,
    updatedAt: now,
    ...patch,
  }
}

let root: Root | null = null
let host: HTMLElement | null = null

function navigation(type: string) {
  vi.spyOn(performance, 'getEntriesByType').mockImplementation((entryType) => {
    if (entryType !== 'navigation') return []
    return [{ type } as unknown as PerformanceEntry]
  })
}

function mockFetch() {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url.includes('/stop')) {
      return new Response(JSON.stringify({ id: ID, status: 'stopped', elapsedSeconds: 1 }), { status: 200 })
    }
    return new Response(
      JSON.stringify({
        id: ID,
        status: 'running',
        mode: 'work',
        durationSeconds: 50,
        startedAt: new Date().toISOString(),
        remainingSeconds: 49,
      }),
      { status: 200 },
    )
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

async function mount(strict = false) {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  const tree: ReactNode = (
    <FocusTimerProvider>
      <Probe />
    </FocusTimerProvider>
  )
  await act(async () => {
    root?.render(strict ? <StrictMode>{tree}</StrictMode> : tree)
  })
}

async function until(read: () => boolean) {
  for (let attempt = 0; attempt < 20 && !read(); attempt += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10))
    })
  }
}

function probe(): HTMLElement {
  const node = host?.querySelector('[data-phase]')
  if (!(node instanceof HTMLElement)) throw new Error('timer probe is missing')
  return node
}

function stopCalls(fetchMock: ReturnType<typeof mockFetch>) {
  return fetchMock.mock.calls.filter((call) => String(call[0]).includes('/stop'))
}

afterEach(async () => {
  if (root) {
    await act(async () => {
      root?.unmount()
      await Promise.resolve()
    })
  }
  host?.remove()
  root = null
  host = null
  resetLeaveForTests()
  sessionStorage.clear()
  localStorage.clear()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('focus timer resume', () => {
  it('resumes a reload that was only marked as left, and clears that mark', async () => {
    navigation('reload')
    const fetchMock = mockFetch()
    const now = Date.now()
    writeTabRun(sessionStorage, localStorage, savedRun({ leftAt: now }))

    await mount(true)
    await until(() => probe().dataset.phase === 'running' && readTabRun(sessionStorage)?.leftAt === undefined)

    expect(probe().dataset.phase).toBe('running')
    expect(Number(probe().dataset.duration)).toBe(50)
    expect(Number(probe().dataset.remaining)).toBeGreaterThan(0)
    expect(Number(probe().dataset.remaining)).toBeLessThanOrEqual(50)
    expect(readTabRun(sessionStorage)?.leftAt).toBeUndefined()
    expect(stopCalls(fetchMock)).toHaveLength(0)
  })

  it('does not put leftAt back when a resumed timer is extended', async () => {
    navigation('reload')
    mockFetch()
    writeTabRun(sessionStorage, localStorage, savedRun({ leftAt: Date.now() }))

    await mount(true)
    await until(() => probe().dataset.phase === 'running' && readTabRun(sessionStorage)?.leftAt === undefined)

    await act(async () => {
      host?.querySelector('button')?.click()
    })
    await until(() => Number(probe().dataset.duration) === 50 + 5 * 60)

    const sessionRaw = sessionStorage.getItem('focus.liveRun') ?? ''
    const localRaw = localStorage.getItem('focus.liveRuns') ?? ''
    expect(sessionRaw).not.toContain('leftAt')
    expect(localRaw).not.toContain('leftAt')
    expect(readTabRun(sessionStorage)?.durationSeconds).toBe(350)
  })

  it('stops a stored run that was left without a reload', async () => {
    navigation('navigate')
    const fetchMock = mockFetch()
    writeTabRun(sessionStorage, localStorage, savedRun({ leftAt: Date.now() }))

    await mount()
    await until(() => stopCalls(fetchMock).length > 0)

    expect(stopCalls(fetchMock).length).toBeGreaterThan(0)
    expect(probe().dataset.phase).toBe('idle')
    expect(readTabRun(sessionStorage)).toBeNull()
  })

  it('a visible pagehide sends the leave time so a short close is not the whole plan', async () => {
    navigation('navigate')
    const fetchMock = mockFetch()
    const startedAt = new Date(Date.now() - 10_000).toISOString()
    writeTabRun(
      sessionStorage,
      localStorage,
      savedRun({
        startedAt,
        durationSeconds: 5 * 60,
        deadlineMs: Date.now() + 290_000,
      }),
    )
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })

    await mount()
    await until(() => probe().dataset.phase === 'running')
    expect(stopCalls(fetchMock)).toHaveLength(0)

    const event = new Event('pagehide')
    Object.defineProperty(event, 'persisted', { value: false })
    await act(async () => {
      window.dispatchEvent(event)
    })
    await until(() => stopCalls(fetchMock).length > 0)

    expect(document.visibilityState).toBe('visible')
    const init = (stopCalls(fetchMock)[0] as unknown as [string, RequestInit])[1]
    const body = JSON.parse(String(init.body)) as { durationSeconds?: number; leftAt?: string }
    expect(body.durationSeconds).toBe(5 * 60)
    expect(body.leftAt).toEqual(expect.any(String))
    const openMs = Date.parse(body.leftAt ?? '') - Date.parse(startedAt)
    expect(openMs).toBeGreaterThan(8_000)
    expect(openMs).toBeLessThan(20_000)
    expect(probe().dataset.phase).toBe('running')
  })

  it('continues an extended session after a leave past the original length', async () => {
    navigation('navigate')
    const fetchMock = mockFetch()
    const now = Date.now()
    writeTabRun(
      sessionStorage,
      localStorage,
      savedRun({
        durationSeconds: 25 * 60,
        startedAt: new Date(now - 24 * 60 * 1000).toISOString(),
        deadlineMs: now + 60_000,
      }),
    )

    await mount()
    await until(() => probe().dataset.phase === 'running')
    await act(async () => {
      host?.querySelector('button')?.click()
    })
    await until(() => Number(probe().dataset.duration) === 30 * 60)

    const event = new Event('pagehide')
    Object.defineProperty(event, 'persisted', { value: false })
    await act(async () => {
      window.dispatchEvent(event)
    })
    await until(() => stopCalls(fetchMock).length > 0)
    const stopBody = JSON.parse(String((stopCalls(fetchMock)[0] as unknown as [string, RequestInit])[1].body)) as {
      durationSeconds?: number
      leftAt?: string
    }
    expect(stopBody.durationSeconds).toBe(30 * 60)
    expect(stopBody.leftAt).toEqual(expect.any(String))

    await act(async () => {
      root?.unmount()
      await Promise.resolve()
    })
    root = null
    navigation('reload')
    await mount()
    await until(() => Number(probe().dataset.remaining) < 10 * 60 && probe().dataset.phase === 'running')

    const continueCall = fetchMock.mock.calls.find((call) => String(call[0]).includes('/continue')) as
      | [string, RequestInit]
      | undefined
    const continueBody = JSON.parse(String(continueCall?.[1].body)) as { durationSeconds?: number }
    expect(continueBody.durationSeconds).toBe(30 * 60)
    expect(Number(probe().dataset.duration)).toBe(30 * 60)
    expect(Number(probe().dataset.remaining)).toBeGreaterThan(3 * 60)
    expect(Number(probe().dataset.remaining)).toBeLessThanOrEqual(6 * 60)
  })

  it('keeps a closed tab for another try when the stop does not succeed', async () => {
    navigation('navigate')
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/stop')) return new Response(JSON.stringify({ error: 'unavailable' }), { status: 500 })
      return new Response(JSON.stringify({ id: ID, status: 'running', mode: 'work', durationSeconds: 50 }), { status: 200 })
    })
    vi.stubGlobal('fetch', fetchMock)
    const now = Date.now()
    const closed = savedRun({
      tabId: '11111111-1111-4111-8111-222222222222',
      deadlineMs: now + 25 * 60 * 1000,
      durationSeconds: 25 * 60,
      leftAt: now - POMODORO_STALE_MS - 1,
    })
    writeTabRun(sessionStorage, localStorage, closed)
    sessionStorage.removeItem('focus.liveRun')

    await mount()
    await until(() => stopCalls(fetchMock).length > 0)
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
    })

    expect(localStorage.getItem('focus.liveRuns')).toContain(ID)
  })

  it('forgets a closed tab when the server says that session is already gone', async () => {
    navigation('navigate')
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/stop')) return new Response(JSON.stringify({ error: 'not_found' }), { status: 404 })
      return new Response(JSON.stringify({ id: ID, status: 'running', mode: 'work', durationSeconds: 50 }), { status: 200 })
    })
    vi.stubGlobal('fetch', fetchMock)
    const now = Date.now()
    const closed = savedRun({
      tabId: '11111111-1111-4111-8111-222222222222',
      deadlineMs: now + 25 * 60 * 1000,
      durationSeconds: 25 * 60,
      leftAt: now - POMODORO_STALE_MS - 1,
    })
    writeTabRun(sessionStorage, localStorage, closed)
    sessionStorage.removeItem('focus.liveRun')

    await mount()
    await until(() => !localStorage.getItem('focus.liveRuns')?.includes(ID))

    expect(stopCalls(fetchMock).length).toBeGreaterThan(0)
    expect(localStorage.getItem('focus.liveRuns') ?? '').not.toContain(ID)
  })

  it('a later visit stops a tab that was closed while the page still looked visible', async () => {
    navigation('navigate')
    const fetchMock = mockFetch()
    const now = Date.now()
    const closed = savedRun({
      tabId: '11111111-1111-4111-8111-222222222222',
      deadlineMs: now + 25 * 60 * 1000,
      durationSeconds: 25 * 60,
      leftAt: now - POMODORO_STALE_MS - 1,
    })
    writeTabRun(sessionStorage, localStorage, closed)
    sessionStorage.removeItem('focus.liveRun')

    await mount()
    await until(() => stopCalls(fetchMock).length > 0)

    expect(stopCalls(fetchMock).length).toBeGreaterThan(0)
    expect(String(stopCalls(fetchMock)[0]?.[0])).toContain(ID)
    expect(probe().dataset.phase).toBe('idle')
  })

  it('forgets a closed tab when the server says the stop is already finished', async () => {
    navigation('navigate')
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/stop')) return new Response(JSON.stringify({ error: 'already_stopped' }), { status: 409 })
      return new Response(JSON.stringify({ id: ID, status: 'running', mode: 'work', durationSeconds: 50 }), { status: 200 })
    })
    vi.stubGlobal('fetch', fetchMock)
    const now = Date.now()
    writeTabRun(
      sessionStorage,
      localStorage,
      savedRun({
        tabId: '11111111-1111-4111-8111-222222222222',
        deadlineMs: now + 25 * 60 * 1000,
        durationSeconds: 25 * 60,
        leftAt: now - POMODORO_STALE_MS - 1,
      }),
    )
    sessionStorage.removeItem('focus.liveRun')

    await mount()
    await until(() => !localStorage.getItem('focus.liveRuns')?.includes(ID))

    expect(stopCalls(fetchMock).length).toBeGreaterThan(0)
    expect(localStorage.getItem('focus.liveRuns') ?? '').not.toContain(ID)
  })

  it('keeps a closed tab when the server says the session is still running', async () => {
    navigation('navigate')
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/stop')) {
        return new Response(JSON.stringify({ id: ID, status: 'running', mode: 'work', elapsedSeconds: 0 }), { status: 200 })
      }
      return new Response(JSON.stringify({ id: ID, status: 'running', mode: 'work', durationSeconds: 50 }), { status: 200 })
    })
    vi.stubGlobal('fetch', fetchMock)
    const now = Date.now()
    writeTabRun(
      sessionStorage,
      localStorage,
      savedRun({
        tabId: '11111111-1111-4111-8111-222222222222',
        deadlineMs: now + 25 * 60 * 1000,
        durationSeconds: 25 * 60,
        leftAt: now - POMODORO_STALE_MS - 1,
      }),
    )
    sessionStorage.removeItem('focus.liveRun')

    await mount()
    await until(() => stopCalls(fetchMock).length > 0)
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
    })

    expect(localStorage.getItem('focus.liveRuns')).toContain(ID)
  })

  it('gives up on a closed tab after the retry limit', async () => {
    navigation('navigate')
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/stop')) {
        return new Response(JSON.stringify({ id: ID, status: 'running', mode: 'work', elapsedSeconds: 0 }), { status: 200 })
      }
      return new Response(JSON.stringify({ id: ID, status: 'running', mode: 'work', durationSeconds: 50 }), { status: 200 })
    })
    vi.stubGlobal('fetch', fetchMock)
    const now = Date.now()
    writeTabRun(
      sessionStorage,
      localStorage,
      savedRun({
        tabId: '11111111-1111-4111-8111-222222222222',
        deadlineMs: now + 25 * 60 * 1000,
        durationSeconds: 25 * 60,
        leftAt: now - POMODORO_STALE_MS - 1,
        stopAttempts: 7,
      }),
    )
    sessionStorage.removeItem('focus.liveRun')

    await mount()
    await until(() => !localStorage.getItem('focus.liveRuns')?.includes(ID))

    expect(localStorage.getItem('focus.liveRuns') ?? '').not.toContain(ID)
  })

  it('does not resume a timer the user already stopped', async () => {
    navigation('reload')
    const fetchMock = mockFetch()
    const saved = savedRun()
    writeTabRun(sessionStorage, localStorage, saved)
    sessionStorage.setItem('focus.userStop', saved.id)

    await mount()
    await until(() => stopCalls(fetchMock).length > 0)

    expect(probe().dataset.phase).toBe('idle')
    expect(fetchMock.mock.calls.some((call) => String(call[0]).includes('/continue'))).toBe(false)
    const body = JSON.parse(String((stopCalls(fetchMock)[0] as unknown as [string, RequestInit])[1].body)) as {
      leftAt?: string
    }
    expect(body.leftAt).toBeUndefined()
  })

  it('a later visit stops a closed tab with that tab’s page id', async () => {
    navigation('navigate')
    const fetchMock = mockFetch()
    const ownerPage = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
    const now = Date.now()
    writeTabRun(
      sessionStorage,
      localStorage,
      savedRun({
        tabId: '11111111-1111-4111-8111-222222222222',
        deadlineMs: now + 25 * 60 * 1000,
        durationSeconds: 25 * 60,
        leftAt: now - POMODORO_STALE_MS - 1,
        pageId: ownerPage,
      }),
    )
    sessionStorage.removeItem('focus.liveRun')

    await mount()
    await until(() => stopCalls(fetchMock).length > 0)

    const body = JSON.parse(String((stopCalls(fetchMock)[0] as unknown as [string, RequestInit])[1].body)) as {
      pageId?: string
    }
    expect(body.pageId).toBe(ownerPage)
  })

  it('a duplicate tab close does not stop a session another tab is holding', async () => {
    navigation('navigate')
    const fetchMock = mockFetch()
    Object.defineProperty(navigator, 'locks', {
      configurable: true,
      value: {
        request() {
          return new Promise(() => {})
        },
        async query() {
          return { held: [] }
        },
      },
    })
    writeTabRun(sessionStorage, localStorage, savedRun())

    await mount()
    const event = new Event('pagehide')
    Object.defineProperty(event, 'persisted', { value: false })
    await act(async () => {
      window.dispatchEvent(event)
    })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
    })

    expect(stopCalls(fetchMock)).toHaveLength(0)
    expect(readTabRun(sessionStorage)?.leftAt).toBeUndefined()
  })

  it('stamps the leave time when this tab cannot take the lock', async () => {
    navigation('reload')
    const fetchMock = mockFetch()
    Object.defineProperty(navigator, 'locks', {
      configurable: true,
      value: {
        request() {
          return Promise.reject(new Error('lock failed'))
        },
        async query() {
          return { held: [] }
        },
      },
    })
    writeTabRun(
      sessionStorage,
      localStorage,
      savedRun({ id: '33333333-3333-4333-8333-333333333333', localKey: 'local-lock' }),
    )

    await mount()
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    const event = new Event('pagehide')
    Object.defineProperty(event, 'persisted', { value: false })
    await act(async () => {
      window.dispatchEvent(event)
    })

    expect(stopCalls(fetchMock)).toHaveLength(0)
    expect(typeof readTabRun(sessionStorage)?.leftAt).toBe('number')
  })

  it('stamps the leave time when a session started on this page cannot take the lock', async () => {
    navigation('navigate')
    const fetchMock = mockFetch()
    Object.defineProperty(navigator, 'locks', {
      configurable: true,
      value: {
        request() {
          return Promise.reject(new Error('lock failed'))
        },
        async query() {
          return { held: [] }
        },
      },
    })

    await mount()
    await act(async () => {
      host?.querySelector<HTMLButtonElement>('[data-action="start"]')?.click()
    })
    await until(() => probe().dataset.phase === 'running' && readTabRun(sessionStorage) !== null)
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    const event = new Event('pagehide')
    Object.defineProperty(event, 'persisted', { value: false })
    await act(async () => {
      window.dispatchEvent(event)
    })

    expect(stopCalls(fetchMock)).toHaveLength(0)
    expect(typeof readTabRun(sessionStorage)?.leftAt).toBe('number')
  })
})
