// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  GUEST_TAB_KEY,
  clearGuestTabMarker,
  readGuestTabMarker,
  reconcileGuestSession,
  resetGuestSessionBootForTests,
  writeGuestTabMarker,
} from './guestSession'

const guest = { id: 'guest-1', username: 'guest_abc', email: 'guest_abc@guest.invalid', isGuest: true }
const ada = { id: 'student-1', username: 'ada', email: 'a@b.c', isGuest: false }

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

beforeEach(() => {
  sessionStorage.clear()
  resetGuestSessionBootForTests()
})

afterEach(() => {
  sessionStorage.clear()
  resetGuestSessionBootForTests()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('guest tab marker', () => {
  it('keeps a guest session when this tab already has the marker', async () => {
    writeGuestTabMarker()
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input) === '/api/me') return jsonResponse(200, guest)
      return jsonResponse(404, { error: 'missing' })
    })
    vi.stubGlobal('fetch', fetchMock)

    await expect(reconcileGuestSession()).resolves.toEqual({ state: 'in', student: guest })
    expect(fetchMock.mock.calls.map((call) => String(call[0]))).toEqual(['/api/me'])
    expect(readGuestTabMarker()).toBe('1')
  })

  it('wipes a leftover guest cookie when a new tab has no marker', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url === '/api/me') return jsonResponse(200, guest)
      if (url === '/api/auth/guest/end' && init?.method === 'POST') return jsonResponse(200, { ok: true })
      return jsonResponse(404, { error: 'missing' })
    })
    vi.stubGlobal('fetch', fetchMock)

    await expect(reconcileGuestSession()).resolves.toEqual({ state: 'out' })
    expect(fetchMock.mock.calls.map((call) => String(call[0]))).toEqual(['/api/me', '/api/auth/guest/end'])
    expect(sessionStorage.getItem(GUEST_TAB_KEY)).toBeNull()
  })

  it('does not wipe a real signed-in account', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input) === '/api/me') return jsonResponse(200, ada)
      return jsonResponse(500, { error: 'no' })
    })
    vi.stubGlobal('fetch', fetchMock)

    await expect(reconcileGuestSession()).resolves.toEqual({ state: 'in', student: ada })
    expect(fetchMock.mock.calls.map((call) => String(call[0]))).toEqual(['/api/me'])
  })

  it('clears a leftover marker after the visitor is signed out', async () => {
    writeGuestTabMarker()
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse(401, { error: 'unauthenticated' })),
    )
    await expect(reconcileGuestSession()).resolves.toEqual({ state: 'out' })
    expect(readGuestTabMarker()).toBeNull()
    clearGuestTabMarker()
  })
})
