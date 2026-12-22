import { IDBFactory, IDBObjectStore } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FlashcardsRepository } from './repository'
import { inspectBackup } from './preview'
import { backupFixture } from './testFixtures'
import { liveSchedules, type LearningDeck, type StudyCommand } from './learning'
import { resetLanguageForTests } from '../i18n/language'

describe('Persistent study transactions and additive v1 upgrade', () => {
  let factory: IDBFactory, repo: FlashcardsRepository, now: number
  beforeEach(() => {
    resetLanguageForTests('de')
    factory = new IDBFactory(); now = new Date(2026, 11, 13, 12).getTime()
    repo = new FlashcardsRepository(factory, undefined, () => now)
    vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({ width: 1, height: 1, close: vi.fn() }))
  })
  afterEach(() => { resetLanguageForTests('en'); vi.restoreAllMocks(); vi.unstubAllGlobals() })
  async function setup() {
    const b = backupFixture()
    for (const schedule of b.schedules) {
      schedule.dueAt = now - 1000
      if (schedule.lastReviewAt !== null) schedule.lastReviewAt = now - 86400000
      if (schedule.introducedAt !== null) schedule.introducedAt = now - 864000000
    }
    const preview = await inspectBackup('test.json', JSON.stringify(b))
    await repo.importBackup(preview, preview.fingerprint)
    return { state: await repo.readLearning(preview.fingerprint, 1), preview }
  }
  async function start(state: LearningDeck) {
    return repo.studyCommand(state.importId, state.deckId, { kind: 'start', expectedRevision: state.revision, visitId: `visit-${state.deckId}`, scope: 'mixed' })
  }
  async function reveal(state: LearningDeck) {
    return repo.studyCommand(state.importId, state.deckId, { kind: 'reveal', expectedRevision: state.revision, visitId: state.visit!.id })
  }
  const command = (s: LearningDeck, actionId = 'rating-1'): StudyCommand => ({ kind: 'rate', expectedRevision: s.revision,
    visitId: s.visit!.id, cardId: s.visit!.currentCardId!, rating: 3, actionId })

  it('upgrades an existing v1 database without changing archives, manifests or module links', async () => {
    const preview = await inspectBackup('original.json', JSON.stringify(backupFixture()))
    const original = { ...preview, importedAt: '2026-12-01T10:00:00Z' }
    await new Promise<void>((resolve, reject) => {
      const request = factory.open('focus-flashcards-v1', 1)
      request.onupgradeneeded = () => {
        const db = request.result
        db.createObjectStore('archives', { keyPath: 'fingerprint' }).add(original)
        db.createObjectStore('imports', { keyPath: 'id' }).add({ id: preview.fingerprint, decks: [{ id: 1 }] })
        db.createObjectStore('moduleLinks', { keyPath: ['importId', 'deckId'] }).add({ importId: preview.fingerprint, deckId: 1, moduleId: 'original-module' })
      }
      request.onerror = () => reject(request.error)
      request.onsuccess = () => { request.result.close(); resolve() }
    })
    const state = await repo.readLearning(preview.fingerprint, 1)
    expect(state.base.schedules).toEqual(preview.backup.schedules.filter(row => row.cardId < 4))
    expect(state.updates).toEqual([]); expect(state.reviews).toEqual([]); expect(state.visit).toBeNull()
    expect(await repo.read(preview.fingerprint)).toEqual(original)
    expect((await repo.readModuleLink(preview.fingerprint, 1))?.moduleId).toBe('original-module')
    expect((await repo.list())[0].id).toBe(preview.fingerprint)
  })
  it('persists grade, current card, schedule and one exact session together; original archive remains byte-identical', async () => {
    const { state, preview } = await setup(), original = await repo.read(preview.fingerprint)
    const revealed = await reveal(await start(state))
    const saved = await repo.studyCommand(state.importId, 1, command(revealed))
    const other = new FlashcardsRepository(factory)
    const read = await other.readLearning(state.importId, 1)
    expect(read).toEqual(saved); expect(read.reviews).toHaveLength(1); expect(read.sessions).toHaveLength(1)
    expect(read.updates).toHaveLength(1); expect(read.visit?.currentCardId).toBe(3); expect(read.visit?.phase).toBe('question')
    expect(await other.read(preview.fingerprint)).toEqual(original)
    const current = await other.readCurrent(preview.fingerprint)
    expect(current?.backup.reviews).toHaveLength(preview.backup.reviews.length + 1)
    expect(current?.backup.studySessions).toHaveLength(preview.backup.studySessions.length + 1)
    expect(current?.backup.media).toEqual(preview.backup.media)
    expect(current?.backup.settings).toEqual(preview.backup.settings)
    expect(current?.backup.schedules.find(row => row.cardId === 2)).toEqual(saved.updates[0])
    await expect(inspectBackup('current.json', JSON.stringify(current?.backup))).resolves.toBeDefined()
  })
  it('does not duplicate a retried grade and rejects different concurrent grades from another tab', async () => {
    const { state } = await setup(), ready = await reveal(await start(state)), c = command(ready)
    const other = new FlashcardsRepository(factory, undefined, () => now)
    const attempts = await Promise.allSettled([repo.studyCommand(state.importId, 1, c), other.studyCommand(state.importId, 1, { ...c, actionId: 'other-click' })])
    expect(attempts.filter(row => row.status === 'fulfilled')).toHaveLength(1)
    expect(attempts.filter(row => row.status === 'rejected')).toHaveLength(1)
    let read = await repo.readLearning(state.importId, 1)
    const committed = read.reviews[0]
    await repo.studyCommand(state.importId, 1, { ...c, actionId: committed.actionId })
    read = await repo.readLearning(state.importId, 1)
    expect(read.reviews).toHaveLength(1); expect(read.sessions).toHaveLength(1)
  })
  it('reserves globally unique numeric review and session IDs across decks', async () => {
    const { state, preview } = await setup()
    const a = await reveal(await start(state)), b = await reveal(await start(await repo.readLearning(state.importId, 2)))
    await Promise.all([repo.studyCommand(state.importId, 1, command(a, 'a')), repo.studyCommand(state.importId, 2, command(b, 'b'))])
    const current = await repo.readCurrent(state.importId)
    const reviews = current!.backup.reviews, sessions = current!.backup.studySessions
    expect(new Set(reviews.map(row => row.id)).size).toBe(preview.backup.reviews.length + 2)
    expect(new Set(sessions.map(row => row.id)).size).toBe(preview.backup.studySessions.length + 2)
    await expect(inspectBackup('current.json', JSON.stringify(current!.backup))).resolves.toBeDefined()
  })
  it('rolls back all learning changes and counters when quota fails, leaving the answer retryable', async () => {
    const { state, preview } = await setup(), ready = await reveal(await start(state)), before = await repo.readCurrent(state.importId)
    const put = IDBObjectStore.prototype.put
    const spy = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...args: Parameters<typeof put>) {
      if (this.name === 'learningCounters') throw new DOMException('Full', 'QuotaExceededError')
      return put.apply(this, args)
    })
    await expect(repo.studyCommand(state.importId, 1, command(ready))).rejects.toThrow('zurückgerollt')
    expect(await repo.readLearning(state.importId, 1)).toEqual(ready)
    expect(await repo.readCurrent(state.importId)).toEqual(before)
    spy.mockRestore()
    const saved = await repo.studyCommand(state.importId, 1, command(ready))
    expect(saved.reviews[0].id).toBe(Math.max(...preview.backup.reviews.map(row => row.id)) + 1)
  })
  it('survives pause, repository recreation and resume without a second session or hidden grade', async () => {
    const { state } = await setup(), ready = await reveal(await start(state))
    const paused = await repo.studyCommand(state.importId, 1, { kind: 'pause', expectedRevision: ready.revision, visitId: ready.visit!.id })
    repo = new FlashcardsRepository(factory, undefined, () => now)
    const read = await repo.readLearning(state.importId, 1)
    expect(read).toEqual(paused); expect(read.reviews).toEqual([]); expect(read.sessions).toEqual([])
    const resumed = await repo.studyCommand(state.importId, 1, { kind: 'resume', expectedRevision: read.revision, visitId: read.visit!.id })
    expect(resumed.visit?.phase).toBe('revealed'); expect(resumed.visit?.id).toBe(ready.visit?.id)
    const saved = await repo.studyCommand(state.importId, 1, command(resumed))
    expect(saved.sessions).toHaveLength(1)
  })
  it('retains the first introduction time and consumes the new-card limit across new visits', async () => {
    const { state } = await setup()
    let s = await repo.studyCommand(state.importId, 1, { kind: 'start', expectedRevision: state.revision, visitId: 'new', scope: 'new' })
    s = await reveal(s)
    s = await repo.studyCommand(state.importId, 1, command(s))
    expect(liveSchedules(s).find(row => row.cardId === 1)?.introducedAt).toBe(now)
    const introducedAt = now
    now = liveSchedules(s).find(row => row.cardId === 1)!.dueAt
    s = await repo.studyCommand(state.importId, 1, { kind: 'refresh', expectedRevision: s.revision, visitId: s.visit!.id })
    s = await reveal(s)
    s = await repo.studyCommand(state.importId, 1, command(s, 'again'))
    expect(liveSchedules(s).find(row => row.cardId === 1)?.introducedAt).toBe(introducedAt)
    expect(s.sessions).toHaveLength(1); expect(s.sessions[0].cardIds).toEqual([1]); expect(s.reviews).toHaveLength(2)
  })
  it('never accesses Focus localStorage or writes an original import while studying', async () => {
    const { state } = await setup(), put = vi.spyOn(IDBObjectStore.prototype, 'put')
    const forbidden = vi.fn(() => { throw new Error('Forbidden') })
    vi.stubGlobal('localStorage', { setItem: forbidden, clear: forbidden, removeItem: forbidden }); vi.stubGlobal('fetch', forbidden)
    const ready = await reveal(await start(state))
    await repo.studyCommand(state.importId, 1, command(ready))
    expect(forbidden).not.toHaveBeenCalled()
    expect(put.mock.instances.every(store => ['learning', 'learningCounters'].includes(store.name))).toBe(true)
  })
})
