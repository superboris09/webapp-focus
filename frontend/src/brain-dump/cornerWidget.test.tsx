// @vitest-environment jsdom
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LanguageProvider } from '../i18n'
import { resetLanguageForTests, setLanguage } from '../i18n/language'
import { FocusTimerProvider, useFocusTimer } from '../focus/FocusTimerProvider'
import { resetLeaveForTests } from '../focus/runResume'
import BrainDumpCorner from './BrainDumpCorner'
import type { BrainItem } from './model'

const ADA = { id: 'ada-id', username: 'ada', email: 'ada@example.com' }
const GRACE = { id: 'grace-id', username: 'grace', email: 'grace@example.com' }

function thought(partial: Partial<BrainItem> & Pick<BrainItem, 'id' | 'text'>): BrainItem {
  return {
    bucket: 'inbox',
    done: false,
    noteDocumentId: null,
    discardedFrom: null,
    createdAt: '2026-12-23T12:00:00.000Z',
    updatedAt: '2026-12-23T12:00:00.000Z',
    ...partial,
  }
}

let root: Root | null = null
let host: HTMLElement | null = null

function TimerControls() {
  const timer = useFocusTimer()
  return (
    <>
      <button
        type="button"
        data-action="seconds"
        onClick={() => {
          timer.setHours('0')
          timer.setMinutes('0')
          timer.setSeconds('1')
        }}
      >
        One second
      </button>
      <button type="button" data-action="pause" onClick={() => timer.chooseMode('pause')}>
        Pause mode
      </button>
      <button type="button" data-action="start" onClick={() => timer.start()}>
        Start
      </button>
      <button type="button" data-action="stop" onClick={() => timer.stop()}>
        Stop
      </button>
      <span data-phase={timer.phase} data-mode={timer.mode} />
    </>
  )
}

async function mount(path: string, extra?: ReactNode) {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  await act(async () => {
    root?.render(
      <LanguageProvider>
        <MemoryRouter initialEntries={[path]}>
          <FocusTimerProvider>
            {extra}
            <BrainDumpCorner />
          </FocusTimerProvider>
        </MemoryRouter>
      </LanguageProvider>,
    )
  })
}

async function until(read: () => boolean, attempts = 40) {
  for (let attempt = 0; attempt < attempts && !read(); attempt += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 25))
    })
  }
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function mockApi(options: {
  student?: typeof ADA | null
  items?: BrainItem[]
  otherItems?: BrainItem[]
}) {
  const store = [...(options.items ?? [])]
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const method = (init?.method ?? 'GET').toUpperCase()
    if (url.includes('/api/me')) {
      if (!options.student) return json({ error: 'unauthenticated' }, 401)
      return json(options.student)
    }
    if (url.includes('/api/focus-sessions') && method === 'POST' && !url.includes('/stop')) {
      const body = JSON.parse(String(init?.body ?? '{}')) as { id?: string; durationSeconds?: number; mode?: string }
      return json({
        id: body.id ?? 'session-1',
        status: 'running',
        mode: body.mode ?? 'work',
        durationSeconds: body.durationSeconds ?? 1,
        startedAt: new Date().toISOString(),
        remainingSeconds: body.durationSeconds ?? 1,
      })
    }
    if (url.includes('/api/focus-sessions') && url.includes('/stop')) {
      return json({ id: 'session-1', status: 'stopped', elapsedSeconds: 1 })
    }
    if (url.includes('/api/focus-sessions')) {
      return json({ id: 'session-1', status: 'running', mode: 'work', durationSeconds: 1 })
    }
    if (url === '/api/brain-dump' || url.startsWith('/api/brain-dump?')) {
      if (method === 'GET') return json({ items: store })
      if (method === 'POST') {
        const body = JSON.parse(String(init?.body ?? '{}')) as { id?: string; text?: string }
        const created = thought({
          id: body.id ?? crypto.randomUUID(),
          text: String(body.text ?? ''),
          createdAt: new Date().toISOString(),
        })
        store.unshift(created)
        return json(created, 201)
      }
    }
    const itemMatch = url.match(/\/api\/brain-dump\/([^/?]+)$/)
    if (itemMatch && method === 'PATCH') {
      const id = decodeURIComponent(itemMatch[1] ?? '')
      const body = JSON.parse(String(init?.body ?? '{}')) as { bucket?: BrainItem['bucket']; done?: boolean; text?: string }
      const current = store.find((entry) => entry.id === id)
      if (!current) return json({ error: 'not_found' }, 404)
      if (body.bucket) current.bucket = body.bucket
      if (typeof body.done === 'boolean') current.done = body.done
      if (typeof body.text === 'string') current.text = body.text
      current.updatedAt = new Date().toISOString()
      return json(current)
    }
    return json({ error: 'not_found' }, 404)
  })
  vi.stubGlobal('fetch', fetchMock)
  return { fetchMock, store }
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
  resetLanguageForTests('en')
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('floating brain dump widget', () => {
  it('renders on a signed-in feature page and stays off public and auth pages', async () => {
    mockApi({ student: ADA, items: [thought({ id: 'one', text: 'buy oat milk' })] })
    await mount('/timer')
    await until(() => host?.querySelector('[data-testid="brain-dump-fab"]') !== null)
    expect(host?.querySelector('[data-testid="brain-dump-fab"]')).not.toBeNull()
    expect(host?.querySelector('.brain-dump-fab-badge')?.textContent).toBe('1')

    await act(async () => {
      root?.unmount()
    })
    host?.remove()
    mockApi({ student: null })
    await mount('/login')
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 40))
    })
    expect(host?.querySelector('[data-testid="brain-dump-fab"]')).toBeNull()

    await act(async () => {
      root?.unmount()
    })
    host?.remove()
    mockApi({ student: ADA, items: [] })
    await mount('/')
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 40))
    })
    expect(host?.querySelector('[data-testid="brain-dump-fab"]')).toBeNull()
  })

  it('adds, lists, and completes a thought without leaving the page', async () => {
    const api = mockApi({ student: ADA, items: [thought({ id: 'keep', text: 'keep this thought' })] })
    await mount('/notes')
    await until(() => host?.querySelector('[data-testid="brain-dump-fab"]') !== null)
    await act(async () => {
      host?.querySelector<HTMLButtonElement>('[data-testid="brain-dump-fab"]')?.click()
    })
    await until(() => host?.querySelector('[data-testid="brain-dump-popover"]') !== null)
    expect(host?.textContent).toContain('keep this thought')

    const input = host?.querySelector<HTMLInputElement>('#brain-dump-corner-input')
    expect(input).not.toBeNull()
    await act(async () => {
      if (!input) return
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
      setter?.call(input, 'pack the charger')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => {
      host?.querySelector<HTMLButtonElement>('.brain-dump-popover-form button[type="submit"]')?.click()
    })
    await until(() => host?.textContent?.includes('pack the charger') === true)
    expect(api.store.some((entry) => entry.text === 'pack the charger')).toBe(true)
    expect(host?.textContent).toContain('pack the charger')

    const done = [...(host?.querySelectorAll('button') ?? [])].find((button) => button.textContent === 'Done')
    await act(async () => {
      done?.click()
    })
    await until(() => host?.textContent?.includes('pack the charger') !== true)
    expect(api.store.find((entry) => entry.text === 'pack the charger')?.done).toBe(true)

    const dismiss = [...(host?.querySelectorAll('button') ?? [])].find((button) => button.textContent === 'Discard')
    await act(async () => {
      dismiss?.click()
    })
    await until(() => host?.textContent?.includes('keep this thought') !== true)
    expect(api.store.find((entry) => entry.text === 'keep this thought')?.bucket).toBe('discarded')
  })

  it('lists only the signed-in student items from the account API', async () => {
    mockApi({
      student: GRACE,
      items: [thought({ id: 'grace-1', text: 'grace only thought' })],
    })
    await mount('/dashboard')
    await until(() => host?.querySelector('[data-testid="brain-dump-fab"]') !== null)
    await act(async () => {
      host?.querySelector<HTMLButtonElement>('[data-testid="brain-dump-fab"]')?.click()
    })
    await until(() => host?.textContent?.includes('grace only thought') === true)
    expect(host?.textContent).toContain('grace only thought')
    expect(host?.textContent).not.toContain('ada secret thought')
  })

  it('shows German labels on the corner widget', async () => {
    setLanguage('de')
    mockApi({ student: ADA, items: [] })
    await mount('/timer')
    await until(() => host?.querySelector('[data-testid="brain-dump-fab"]') !== null)
    expect(host?.querySelector('[data-testid="brain-dump-fab"]')?.getAttribute('aria-label')).toBe('Brain-Dump öffnen')
    await act(async () => {
      host?.querySelector<HTMLButtonElement>('[data-testid="brain-dump-fab"]')?.click()
    })
    await until(() => host?.querySelector('[data-testid="brain-dump-popover"]') !== null)
    expect(host?.textContent).toContain('Hinzufügen')
    expect(host?.textContent).toContain('Gerade wartet nichts.')
  })
})

describe('post-pomodoro brain dump reminder widget', () => {
  it('opens after a work session finishes when items are waiting, and does not open twice', async () => {
    mockApi({ student: ADA, items: [thought({ id: 'wait', text: 'review the outline' })] })
    await mount('/notes', <TimerControls />)
    await until(() => host?.querySelector('[data-testid="brain-dump-fab"]') !== null)
    await act(async () => {
      host?.querySelector<HTMLButtonElement>('[data-action="seconds"]')?.click()
    })
    await until(() => host?.querySelector('[data-phase]') !== null)
    await act(async () => {
      host?.querySelector<HTMLButtonElement>('[data-action="start"]')?.click()
    })
    await until(() => host?.querySelector('[data-testid="brain-dump-reminder"]') !== null, 80)
    expect(host?.querySelector('[data-testid="brain-dump-reminder"]')).not.toBeNull()
    expect(host?.textContent).toContain('Focus session finished')
    expect(host?.textContent).toContain('review the outline')

    await act(async () => {
      const close = [...(host?.querySelectorAll('button') ?? [])].find((button) => button.textContent === 'Close')
      close?.click()
    })
    await until(() => host?.querySelector('[data-testid="brain-dump-reminder"]') === null)
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 80))
    })
    expect(host?.querySelector('[data-testid="brain-dump-reminder"]')).toBeNull()
  })

  it('does not open after a pause session or when nothing is waiting', async () => {
    mockApi({ student: ADA, items: [thought({ id: 'wait', text: 'still waiting' })] })
    await mount('/timer', <TimerControls />)
    await until(() => host?.querySelector('[data-testid="brain-dump-fab"]') !== null)
    await act(async () => {
      host?.querySelector<HTMLButtonElement>('[data-action="pause"]')?.click()
    })
    await act(async () => {
      host?.querySelector<HTMLButtonElement>('[data-action="seconds"]')?.click()
    })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    await act(async () => {
      host?.querySelector<HTMLButtonElement>('[data-action="start"]')?.click()
    })
    await until(() => host?.querySelector('[data-phase]')?.getAttribute('data-phase') === 'finished', 80)
    expect(host?.querySelector('[data-phase]')?.getAttribute('data-mode')).toBe('pause')
    expect(host?.querySelector('[data-testid="brain-dump-reminder"]')).toBeNull()

    await act(async () => {
      root?.unmount()
    })
    host?.remove()
    sessionStorage.clear()
    mockApi({ student: ADA, items: [] })
    await mount('/timer', <TimerControls />)
    await until(() => host?.querySelector('[data-testid="brain-dump-fab"]') !== null)
    await act(async () => {
      host?.querySelector<HTMLButtonElement>('[data-action="seconds"]')?.click()
    })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    await act(async () => {
      host?.querySelector<HTMLButtonElement>('[data-action="start"]')?.click()
    })
    await until(() => host?.querySelector('[data-phase]')?.getAttribute('data-phase') === 'finished', 80)
    expect(host?.querySelector('[data-testid="brain-dump-reminder"]')).toBeNull()
  })
})
