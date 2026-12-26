// @vitest-environment jsdom
import { createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { act } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetLanguageForTests, setLanguage } from '../i18n/language'
import { ModuleProvider } from '../modules/ModuleProvider'
import { FocusTimerProvider } from '../focus/FocusTimerProvider'
import { TransitionProvider } from '../transition/TransitionLayer'
import ForgotPasswordPage from './ForgotPasswordPage'
import LoginPage from './LoginPage'
import ResetPasswordPage from './ResetPasswordPage'
import { requestForgotPassword, requestResetPassword } from './accountClient'
import { forgotPasswordErrors, resetPasswordErrors } from './accountFields'

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function setInput(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  setter?.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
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
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  resetLanguageForTests('en')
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
  resetLanguageForTests('en')
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('forgot and reset password pages', () => {
  it('offers a forgot-password link on the login page', () => {
    const english = wrap(createElement(LoginPage), '/login')
    expect(english).toContain('Forgot password?')
    expect(english).toContain('href="/forgot-password"')

    setLanguage('de')
    const german = wrap(createElement(LoginPage), '/login')
    expect(german).toContain('Passwort vergessen?')
  })

  it('renders the forgot-password form in English and German', () => {
    const english = wrap(createElement(ForgotPasswordPage), '/forgot-password')
    expect(english).toContain('Reset the password for this account.')
    expect(english).toContain('Send reset link')
    expect(english).toContain('Back to log in')

    setLanguage('de')
    const german = wrap(createElement(ForgotPasswordPage), '/forgot-password')
    expect(german).toContain('Setze das Passwort für dieses Konto zurück.')
    expect(german).toContain('Link zum Zurücksetzen senden')
  })

  it('shows a missing-token message on the reset page', () => {
    const html = wrap(createElement(ResetPasswordPage), '/reset-password')
    expect(html).toContain('This reset link is missing or incomplete.')
    expect(html).toContain('Request a new reset link')
    expect(html).not.toContain('Save new password')
  })

  it('renders the reset form when a token is present', () => {
    const html = wrap(createElement(ResetPasswordPage), '/reset-password?token=abcdefghijklmnopqrstuv')
    expect(html).toContain('Choose a new password.')
    expect(html).toContain('Save new password')
    expect(html).toContain('Repeat password')
  })

  it('reuses signup password rules and requires a matching confirmation', () => {
    expect(forgotPasswordErrors('')).toEqual({ email: 'Enter an email address.' })
    expect(resetPasswordErrors('short', 'short').password).toBe('Use at least 8 characters.')
    expect(resetPasswordErrors('long-enough', 'other').confirm).toBe('Enter the same password again.')
    expect(resetPasswordErrors('long-enough', 'long-enough')).toEqual({})
  })

  it('posts the forgot-password request and treats any 200 as sent', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(200, { ok: true, message: 'If an account exists for that email, we sent a reset link.' }),
    )
    vi.stubGlobal('fetch', fetchMock)
    const result = await requestForgotPassword('  ada@example.com  ', 'de')
    expect(result.state).toBe('sent')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(JSON.parse(String(init.body))).toEqual({ email: 'ada@example.com', locale: 'de' })
  })

  it('maps an invalid reset token to the invalid state', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse(400, {
          error: 'invalid',
          errors: { token: 'This reset link is invalid or has expired.' },
          message: 'This reset link is invalid or has expired.',
        }),
      ),
    )
    const result = await requestResetPassword('abcdefghijklmnopqrstuv', 'long-enough')
    expect(result.state).toBe('invalid')
    expect(result.message).toBe('This reset link is invalid or has expired.')
  })
})

describe('forgot and reset password interactions', () => {
  let root: Root | null = null
  let container: HTMLDivElement | null = null

  afterEach(() => {
    act(() => {
      root?.unmount()
    })
    container?.remove()
    root = null
    container = null
  })

  async function mount(page: ReturnType<typeof createElement>, path: string) {
    container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)
    await act(async () => {
      root?.render(
        createElement(
          MemoryRouter,
          { initialEntries: [path] },
          createElement(
            ModuleProvider,
            null,
            createElement(FocusTimerProvider, null, createElement(TransitionProvider, null, page)),
          ),
        ),
      )
    })
    return container
  }

  it('shows the generic confirmation after a successful forgot-password submit', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse(200, { ok: true, message: 'If an account exists for that email, we sent a reset link.' })),
    )
    const view = await mount(createElement(ForgotPasswordPage), '/forgot-password')
    const email = view.querySelector('input[name=email]') as HTMLInputElement
    await act(async () => {
      setInput(email, 'ada@example.com')
    })
    await act(async () => {
      view.querySelector('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      await Promise.resolve()
    })
    expect(view.textContent).toContain('If an account exists for that email, we sent a reset link.')
  })

  it('shows a success state after a completed reset', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(200, { ok: true })))
    const view = await mount(createElement(ResetPasswordPage), '/reset-password?token=abcdefghijklmnopqrstuv')
    const password = view.querySelector('input[name=password]') as HTMLInputElement
    const confirm = view.querySelector('input[name=confirm]') as HTMLInputElement
    await act(async () => {
      setInput(password, 'long-enough')
      setInput(confirm, 'long-enough')
    })
    await act(async () => {
      view.querySelector('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      await Promise.resolve()
    })
    expect(view.textContent).toContain('Your password was updated. Log in with the new password.')
  })
})
