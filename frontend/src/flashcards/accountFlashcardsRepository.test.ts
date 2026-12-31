import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AccountFlashcardsRepository } from './accountFlashcardsRepository'
import { FlashcardsRepository } from './repository'
import { resetLanguageForTests } from '../i18n/language'

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('Account flashcard cache pull', () => {
  let factory: IDBFactory
  let workspace: unknown
  let revision: number

  beforeEach(async () => {
    resetLanguageForTests('en')
    factory = new IDBFactory()
    const local = new FlashcardsRepository(factory, 'seed-flashcards')
    await local.createDeck('Account Sync Deck', 'universitaet')
    workspace = JSON.parse(await local.exportWorkspace()) as unknown
    revision = 2
    vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({ width: 1, height: 1, close: vi.fn() }))
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input)
        if (url === '/api/flashcards/workspace?meta=1') return jsonResponse(200, { revision, workspace: null })
        if (url === '/api/flashcards/workspace') return jsonResponse(200, { revision, workspace })
        return jsonResponse(404, { error: 'missing' })
      }),
    )
  })

  afterEach(() => {
    resetLanguageForTests('en')
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('loads the account deck when the overview reads the cache twice at once', async () => {
    const repo = new AccountFlashcardsRepository('student-1', factory)
    const [listed, snapshot] = await Promise.all([repo.list(), repo.readPlanningSnapshot()])
    expect(listed[0]?.decks[0]?.name).toBe('Account Sync Deck')
    expect(snapshot.states[0]?.deckId).toBe(1)
  })

  it('lets two account repositories restore the same student cache together', async () => {
    const first = new AccountFlashcardsRepository('student-1', factory)
    const second = new AccountFlashcardsRepository('student-1', factory)
    const [left, right] = await Promise.all([first.list(), second.list()])
    expect(left[0]?.decks[0]?.name).toBe('Account Sync Deck')
    expect(right[0]?.decks[0]?.name).toBe('Account Sync Deck')
  })

  it('creates a deck on the account without waiting on its own cache lock', async () => {
    let saved: unknown = workspace
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (url === '/api/flashcards/workspace?meta=1') return jsonResponse(200, { revision, workspace: null })
        if (url === '/api/flashcards/workspace' && (!init || init.method === undefined || init.method === 'GET')) {
          return jsonResponse(200, { revision, workspace: saved })
        }
        if (url.startsWith('/api/flashcards/workspace?expectedRevision=') && init?.method === 'PUT') {
          saved = JSON.parse(String(init.body)) as unknown
          revision += 1
          return jsonResponse(200, { revision })
        }
        return jsonResponse(404, { error: 'missing' })
      }),
    )
    const repo = new AccountFlashcardsRepository('student-1', factory)
    const created = await repo.createDeck('Second Account Deck', 'universitaet')
    const listed = await repo.list()
    expect(created.deckId).toBeGreaterThan(0)
    expect(listed.flatMap((entry) => entry.decks.map((deck) => deck.name))).toEqual(
      expect.arrayContaining(['Account Sync Deck', 'Second Account Deck']),
    )
  })
})
