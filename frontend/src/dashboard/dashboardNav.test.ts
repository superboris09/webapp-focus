// @vitest-environment jsdom
import { createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { act } from 'react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetLanguageForTests } from '../i18n/language'
import { FEATURE_MENU } from './dashboardHub'
import DashboardPage from './DashboardPage'

const FEATURES = [
  { id: 'pomodoro', href: '/timer', en: 'Pomodoro', de: 'Pomodoro' },
  { id: 'timetable', href: '/timetable', en: 'Timetable', de: 'Stundenplan' },
  { id: 'study', href: '/study', en: 'Study', de: 'Studium' },
  { id: 'flashcards', href: '/flashcards', en: 'Flashcards', de: 'Karteikarten' },
  { id: 'notes', href: '/notes', en: 'Notes', de: 'Notizen' },
  { id: 'check-in', href: '/check-in', en: 'Check-in', de: 'Check-in' },
  { id: 'brain-dump', href: '/brain-dump', en: 'Brain dump', de: 'Brain-Dump' },
  { id: 'reflection', href: '/reflection', en: 'Weekly reflection', de: 'Wochenrückblick' },
  { id: 'performance', href: '/performance', en: 'Performance', de: 'Leistung' },
] as const

function PathProbe() {
  const location = useLocation()
  return createElement('p', { 'data-path': location.pathname }, location.pathname)
}

function mockNetwork() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url === '/api/me') {
        return new Response(JSON.stringify({ error: 'unauthenticated' }), { status: 401 })
      }
      return new Response(JSON.stringify({ error: 'missing' }), { status: 404 })
    }),
  )
}

async function renderDashboard(language: 'en' | 'de') {
  resetLanguageForTests(language)
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root: Root = createRoot(container)
  await act(async () => {
    root.render(
      createElement(
        MemoryRouter,
        { initialEntries: ['/dashboard'] },
        createElement(
          Routes,
          null,
          createElement(Route, { path: '/dashboard', element: createElement(DashboardPage) }),
          createElement(Route, { path: '*', element: createElement(PathProbe) }),
        ),
      ),
    )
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

beforeEach(() => {
  localStorage.clear()
  mockNetwork()
  if (typeof window.matchMedia !== 'function') {
    window.matchMedia = ((query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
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

describe('dashboard feature list', () => {
  it('points every available feature at the matching route', () => {
    for (const feature of FEATURES) {
      expect(FEATURE_MENU.find((item) => item.id === feature.id)).toEqual({
        id: feature.id,
        label: feature.en,
        available: true,
        href: feature.href,
      })
    }
  })

  it.each(['en', 'de'] as const)('lists every feature in %s and opens the matching page', async (language) => {
    const view = await renderDashboard(language)
    expect(view.container.querySelector('.dragon, .select-hero')).toBeTruthy()
    expect(view.container.querySelector('.puppy')).toBeNull()
    for (const feature of FEATURES) {
      const option = view.container.querySelector(`#feature-option-${feature.id}`)
      expect(option, feature.id).toBeTruthy()
      expect(option?.textContent).toContain(feature[language])
      expect(option?.getAttribute('aria-disabled')).toBeNull()
    }
    view.cleanup()

    for (const feature of FEATURES) {
      const next = await renderDashboard(language)
      const option = next.container.querySelector(`#feature-option-${feature.id}`) as HTMLButtonElement
      await act(async () => {
        option.click()
      })
      expect(next.container.querySelector('[data-path]')?.textContent).toBe(feature.href)
      next.cleanup()
    }
  })
})
