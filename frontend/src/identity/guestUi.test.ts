// @vitest-environment jsdom
import { createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { act } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import DashboardPage from '../dashboard/DashboardPage'
import { resetLanguageForTests } from '../i18n/language'
import IntroPage from '../public/IntroPage'
import SiteHeader from '../shell/SiteHeader'
import LoginPage from './LoginPage'
import SignupPage from './SignupPage'
import GuestNotice from './GuestNotice'
import { resetGuestSessionBootForTests } from './guestSession'
import { ModuleProvider } from '../modules/ModuleProvider'
import { FocusTimerProvider } from '../focus/FocusTimerProvider'
import { TransitionProvider } from '../transition/TransitionLayer'

const guest = { id: 'guest-1', username: 'guest_abc', email: 'guest_abc@guest.invalid', isGuest: true }

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function wrap(page: ReturnType<typeof createElement>, path: string) {
  return renderToStaticMarkup(
    createElement(
      MemoryRouter,
      { initialEntries: [path] },
      createElement(ModuleProvider, null, createElement(FocusTimerProvider, null, createElement(TransitionProvider, null, page))),
    ),
  )
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  resetLanguageForTests('en')
  resetGuestSessionBootForTests()
  if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as typeof ResizeObserver
  }
  if (typeof window.matchMedia !== 'function') {
    window.matchMedia = ((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent() {
        return false
      },
    })) as typeof window.matchMedia
  }
})

afterEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  resetLanguageForTests('en')
  resetGuestSessionBootForTests()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('Continue as Guest entry points', () => {
  it.each([
    ['/', createElement(IntroPage), 'Continue as Guest', 'Als Gast fortfahren'],
    ['/login', createElement(LoginPage), 'Continue as Guest', 'Als Gast fortfahren'],
    ['/signup', createElement(SignupPage), 'Continue as Guest', 'Als Gast fortfahren'],
  ] as const)('shows the guest button on %s in English and German', (path, page, en, de) => {
    resetLanguageForTests('en')
    expect(wrap(page, path)).toContain(en)
    resetLanguageForTests('de')
    expect(wrap(page, path)).toContain(de)
  })
})

describe('guest notice and top bar', () => {
  it('shows the guest badge, sign-up link, and exit button without extra feature links', async () => {
    sessionStorage.setItem('focus-guest-tab', '1')
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        if (String(input) === '/api/me') return jsonResponse(200, guest)
        return jsonResponse(404, { error: 'missing' })
      }),
    )

    const container = document.createElement('div')
    document.body.appendChild(container)
    const root: Root = createRoot(container)
    await act(async () => {
      root.render(
        createElement(
          MemoryRouter,
          { initialEntries: ['/dashboard'] },
          createElement('div', null, createElement(SiteHeader), createElement(GuestNotice), createElement(DashboardPage)),
        ),
      )
    })
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(container.textContent).toContain('Guest')
    expect(container.textContent).toContain('Guest mode: this data is deleted when you close the app.')
    expect(container.textContent).toContain('Sign up')
    expect(container.textContent).toContain('Exit guest')
    expect(container.querySelector('a[href="/dashboard"]')?.textContent).toBe('Dashboard')
    expect(container.querySelector('a[href="/timer"]')).toBeNull()
    expect(container.textContent).not.toContain('Log out')
    expect(container.textContent).not.toContain(guest.username)

    resetLanguageForTests('de')
    await act(async () => {
      root.render(
        createElement(
          MemoryRouter,
          { initialEntries: ['/dashboard'] },
          createElement('div', null, createElement(SiteHeader), createElement(GuestNotice), createElement(DashboardPage)),
        ),
      )
    })
    await act(async () => {
      await Promise.resolve()
    })
    expect(container.textContent).toContain('Gast')
    expect(container.textContent).toContain('Gastmodus: Diese Daten werden gelöscht, wenn du die App schließt.')
    expect(container.textContent).toContain('Registrieren')
    expect(container.textContent).toContain('Gastmodus beenden')

    act(() => {
      root.unmount()
    })
    container.remove()
  })
})
