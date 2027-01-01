// @vitest-environment jsdom
import { createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { act } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetLanguageForTests } from '../i18n/language'
import SiteHeader from './SiteHeader'

const ada = { id: 'student-1', username: 'ada', email: 'a@b.c' }

const FEATURE_HREFS = ['/timer', '/timetable', '/study', '/flashcards', '/notes']
const FEATURE_LABELS = {
  en: ['Timer', 'Timetable', 'Study', 'Flashcards', 'Notes'],
  de: ['Timer', 'Stundenplan', 'Studium', 'Karteikarten', 'Notizen'],
} as const

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function mockSignedIn() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url === '/api/me') return jsonResponse(200, ada)
      return jsonResponse(404, { error: 'missing' })
    }),
  )
}

async function renderHeader(path: string) {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root: Root = createRoot(container)
  await act(async () => {
    root.render(createElement(MemoryRouter, { initialEntries: [path] }, createElement(SiteHeader)))
  })
  await act(async () => {
    await Promise.resolve()
  })
  return {
    container,
    cleanup() {
      act(() => {
        root.unmount()
      })
      container.remove()
    },
  }
}

function headerHrefs(container: HTMLElement) {
  return [...container.querySelectorAll('.header-nav a')].map((link) => link.getAttribute('href'))
}

beforeEach(() => {
  localStorage.clear()
  resetLanguageForTests('en')
  if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as typeof ResizeObserver
  }
})

afterEach(() => {
  localStorage.clear()
  resetLanguageForTests('en')
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('signed-in top bar', () => {
  it.each([
    ['/dashboard', 'en'],
    ['/timer', 'en'],
    ['/timetable', 'en'],
    ['/study', 'en'],
    ['/flashcards', 'en'],
    ['/notes', 'en'],
    ['/check-in', 'en'],
    ['/brain-dump', 'en'],
    ['/reflection', 'en'],
    ['/performance', 'en'],
    ['/dashboard', 'de'],
    ['/timer', 'de'],
  ] as const)('keeps only Dashboard among feature links on %s in %s', async (path, language) => {
    mockSignedIn()
    resetLanguageForTests(language)
    const view = await renderHeader(path)
    expect(view.container.textContent).toContain('ada')
    expect(view.container.textContent).toContain(language === 'de' ? 'Abmelden' : 'Log out')
    expect(view.container.querySelector('a[href="/dashboard"]')?.textContent).toBe('Dashboard')
    expect(view.container.querySelector('a[href="/account#settings"]')?.textContent).toBe(language === 'de' ? 'Einstellungen' : 'Settings')
    expect(view.container.querySelector('a[href="/account"]')?.textContent).toBe(language === 'de' ? 'Konto' : 'Account')
    expect(headerHrefs(view.container).slice(0, 3)).toEqual(['/dashboard', '/account#settings', '/account'])
    expect(view.container.querySelector('.language-switch')).toBeNull()
    expect(view.container.querySelector('.theme-switch')).toBeTruthy()
    for (const href of FEATURE_HREFS) {
      expect(headerHrefs(view.container)).not.toContain(href)
    }
    for (const label of FEATURE_LABELS[language]) {
      expect([...view.container.querySelectorAll('.header-nav a')].map((link) => link.textContent)).not.toContain(label)
    }
    view.cleanup()
  })

  it('keeps login and sign-up on public pages without the old feature links', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse(401, { error: 'unauthenticated' })),
    )
    const view = await renderHeader('/login')
    expect(view.container.querySelector('a[href="/dashboard"]')).toBeTruthy()
    expect(view.container.querySelector('a[href="/account#settings"]')?.textContent).toBe('Settings')
    expect(view.container.querySelector('a[href="/account"]')?.textContent).toBe('Account')
    expect(view.container.querySelector('.language-switch')).toBeNull()
    expect(view.container.querySelector('a[href="/login"]')?.textContent).toBe('Log in')
    expect(view.container.querySelector('a[href="/signup"]')?.textContent).toBe('Sign up')
    for (const href of FEATURE_HREFS) {
      expect(headerHrefs(view.container)).not.toContain(href)
    }
    view.cleanup()
  })

  it('marks Settings as the current page on the account settings hash', async () => {
    mockSignedIn()
    const view = await renderHeader('/account#settings')
    expect(view.container.querySelector('a[href="/account#settings"]')?.getAttribute('aria-current')).toBe('page')
    expect(view.container.querySelector('a[href="/account"]')?.getAttribute('aria-current')).toBeNull()
    view.cleanup()
  })
})
