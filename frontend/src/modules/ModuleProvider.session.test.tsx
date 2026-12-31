// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { notifySessionChanged } from '../identity/guestSession'
import { MODULE_STORAGE_KEY } from './localStorageModuleRepository'
import { ModuleProvider } from './ModuleProvider'
import { useModules } from './useModules'

const localModule = {
  id: '00000000-0000-4000-8000-000000000001',
  name: 'Browser Subject',
  examDate: null,
  creditPoints: 5,
  examAttempt: 1,
  difficulty: 'medium',
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
}

const accountModule = {
  ...localModule,
  id: '00000000-0000-4000-8000-000000000002',
  name: 'Account Subject',
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function ModuleNames() {
  const { modules, hasLoaded } = useModules()
  return createElement('p', null, hasLoaded ? modules.map((module) => module.name).join(', ') : 'loading')
}

describe('ModuleProvider session rebind', () => {
  let root: Root
  let host: HTMLDivElement
  let signedIn = false

  beforeEach(() => {
    signedIn = false
    localStorage.clear()
    localStorage.setItem(MODULE_STORAGE_KEY, JSON.stringify({ version: 1, modules: [localModule] }))
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input)
        if (url === '/api/me') {
          return signedIn
            ? jsonResponse(200, { id: 'student-1', username: 'ada', email: 'a@b.c', isGuest: false })
            : jsonResponse(401, { error: 'unauthenticated', message: 'Sign in to continue.' })
        }
        if (url === '/api/study-modules') {
          return jsonResponse(200, { revision: 1, modules: [accountModule] })
        }
        return jsonResponse(404, { error: 'missing' })
      }),
    )
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
  })

  afterEach(() => {
    act(() => {
      root.unmount()
    })
    host.remove()
    localStorage.clear()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('loads the account subjects after sign-in and the browser copy after sign-out', async () => {
    await act(async () => {
      root.render(createElement(ModuleProvider, null, createElement(ModuleNames)))
    })
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(host.textContent).toContain('Browser Subject')
    expect(host.textContent).not.toContain('Account Subject')

    signedIn = true
    await act(async () => {
      notifySessionChanged()
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(host.textContent).toContain('Account Subject')
    expect(host.textContent).not.toContain('Browser Subject')

    signedIn = false
    await act(async () => {
      notifySessionChanged()
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(host.textContent).toContain('Browser Subject')
    expect(host.textContent).not.toContain('Account Subject')
  })
})
