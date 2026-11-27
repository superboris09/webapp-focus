import { afterEach, describe, expect, it, vi } from 'vitest'
import { saveCheckIn, savePhoneCheckIn } from './client'
import type { CheckIn } from './model'

afterEach(() => {
  vi.unstubAllGlobals()
})

const checkIn: CheckIn = {
  id: 'row',
  energy: 'okay',
  mood: null,
  note: 'words',
  createdAt: '2026-11-18T12:00:00.000Z',
  updatedAt: '2026-11-18T16:00:00.000Z',
}

describe('check-in requests', () => {
  it('leaves the version fields off a live save', async () => {
    let sent = ''
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      sent = typeof init?.body === 'string' ? init.body : ''
      return Response.json({ ...checkIn, updatedAt: '2026-11-18T17:00:00.000Z' }, { status: 200 })
    })
    vi.stubGlobal('fetch', fetchMock)
    const saved = await saveCheckIn(checkIn)
    expect(saved.ok).toBe(true)
    const body = JSON.parse(sent) as Record<string, unknown>
    expect(body).toEqual({
      id: 'row',
      energy: 'okay',
      mood: null,
      note: 'words',
      createdAt: '2026-11-18T12:00:00.000Z',
    })
    if (saved.ok) expect(saved.checkIn.updatedAt).toBe('2026-11-18T17:00:00.000Z')
  })

  it('sends the phone-copy marker and keeps a changed account copy', async () => {
    const account = { ...checkIn, note: 'account', updatedAt: '2026-11-18T18:00:00.000Z' }
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ error: 'changed', message: 'Changed.', item: account }, { status: 409 })),
    )
    const result = await savePhoneCheckIn({
      ...checkIn,
      mood: null,
      updatedAt: '2026-11-18T15:00:00.000Z',
      sentAt: '2026-11-18T15:00:01.000Z',
      baseUpdatedAt: null,
    })
    expect(result).toEqual({ ok: false, status: 409, code: 'changed', item: account })
  })
})
