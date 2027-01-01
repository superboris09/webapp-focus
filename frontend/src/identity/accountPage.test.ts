// @vitest-environment jsdom
import { createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { act } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetLanguageForTests } from '../i18n/language'
import AccountPage from './AccountPage'
import { resetGuestSessionBootForTests } from './guestSession'

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

async function renderAccount() {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root: Root = createRoot(container)
  await act(async () => {
    root.render(createElement(MemoryRouter, { initialEntries: ['/account'] }, createElement(AccountPage)))
  })
  await act(async () => {
    await Promise.resolve()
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
  sessionStorage.clear()
  resetGuestSessionBootForTests()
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
  sessionStorage.clear()
  resetGuestSessionBootForTests()
  resetLanguageForTests('en')
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('account page', () => {
  it('shows account, downloaded data, and a language list for a signed-in student', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input)
        if (url === '/api/me') {
          return jsonResponse(200, { id: 'student-1', username: 'ada', email: 'ada@example.com', isGuest: false })
        }
        if (url === '/api/notes/documents') {
          return jsonResponse(200, { documents: [{ id: 'note-1', name: 'Lecture 1.pdf' }] })
        }
        return jsonResponse(404, { error: 'missing' })
      }),
    )

    const view = await renderAccount()
    expect(view.container.textContent).toContain('Your account and settings.')
    expect(view.container.textContent).toContain('ada')
    expect(view.container.textContent).toContain('ada@example.com')
    expect(view.container.textContent).toContain('Downloaded data')
    expect(view.container.textContent).toContain('Download account data')
    expect(view.container.textContent).toContain('Lecture 1.pdf')
    expect(view.container.querySelector('a[href="/api/notes/documents/note-1/file?kind=original"]')).toBeTruthy()
    expect(view.container.querySelector('.language-switch')).toBeNull()
    expect(view.container.querySelector('#settings')?.textContent).toContain('Settings')

    const language = view.container.querySelector('.language-choice-button')
    await act(async () => {
      language?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    expect(view.container.querySelector('[role="listbox"]')?.textContent).toContain('German')
    view.cleanup()
  })

  it('keeps language available when nobody is signed in', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse(401, { error: 'unauthenticated' })),
    )
    const view = await renderAccount()
    expect(view.container.textContent).toContain('You are not signed in.')
    expect(view.container.textContent).toContain('Sign in to download the data stored on an account.')
    expect(view.container.querySelector('.language-choice-button')).toBeTruthy()
    view.cleanup()
  })
})
