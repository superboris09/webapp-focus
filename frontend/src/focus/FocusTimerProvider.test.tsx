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

  it('a visible pagehide with no reload flag marks the run and does not stop it yet', async () => {
    navigation('navigate')
    const fetchMock = mockFetch()
    writeTabRun(sessionStorage, localStorage, savedRun())
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })

    await mount()
    await until(() => probe().dataset.phase === 'running')
    expect(stopCalls(fetchMock)).toHaveLength(0)

    const event = new Event('pagehide')
    Object.defineProperty(event, 'persisted', { value: false })
    await act(async () => {
      window.dispatchEvent(event)
    })

    expect(document.visibilityState).toBe('visible')
    expect(readTabRun(sessionStorage)?.leftAt).toEqual(expect.any(Number))
    expect(probe().dataset.phase).toBe('running')
    expect(stopCalls(fetchMock)).toHaveLength(0)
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
})
