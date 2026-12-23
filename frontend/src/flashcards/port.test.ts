import { IDBFactory, IDBObjectStore } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FlashcardsRepository } from './repository'
import { backupFixture } from './testFixtures'
import { inspectBackup } from './preview'
import { activeCards, activeDeck, activeSettings, learningPlan, studyHistory, duplicateReport } from './catalog'
import { inspectWorkspace, workspaceDigest } from './workspace'
import { flashcardsIntegration } from './integration'
import { validateDeckPlanForm, type DeckPlanForm } from './mobile/port/planning/form'
import { readDelimitedTable } from './mobile/port/import/delimited'
import { analyzeImport } from './mobile/port/import/analyze'
import { inspectApkg, readAnkiCollection } from './mobile/port/anki/package'
import { zipTestArchive, unzipApkg } from './mobile/port/anki/zip'
import { gradeAnswer } from './mobile/port/vocab/answer'
import type { CatalogCommand } from './management'
import { decodeBase64 } from './mobile/base64'
import { storageNameFor } from './mobile/images'
import { applyStudyCommand } from './learning'
import { summarize } from './repository'
import { resetLanguageForTests } from '../i18n/language'

describe('Mobile port: editing, planning, import, practice and backups', () => {
  let factory: IDBFactory, repo: FlashcardsRepository
  beforeEach(() => { resetLanguageForTests('de'); factory = new IDBFactory(); repo = new FlashcardsRepository(factory); vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({ width: 1, height: 1, close: vi.fn() })) })
  afterEach(() => { resetLanguageForTests('en'); vi.restoreAllMocks(); vi.unstubAllGlobals() })
  async function setup() { const preview = await inspectBackup('original.json', JSON.stringify(backupFixture())); await repo.importBackup(preview, preview.fingerprint); return { preview, state: await repo.readLearning(preview.fingerprint, 1) } }
  type Input<T> = T extends unknown ? Omit<T, 'expectedRevision'|'actionId'> : never
  async function manage(state: Awaited<ReturnType<typeof repo.readLearning>>, command: Input<CatalogCommand>) {
    return repo.catalogCommand(state.importId, state.deckId, { ...command, expectedRevision: state.revision, actionId: crypto.randomUUID() } as CatalogCommand)
  }
  const form: DeckPlanForm = { newCardsPerDay: '12', extraNewToday: '3', uniEnabled: false, examName: '', examDate: '',
    creditPoints: null, examAttempt: null, personalDifficulty: null, introduceBy: '', weekdays: [1,3], minutes: '25', goalOverride: '7' }
  it('creates a native deck and cards, renames and edits without changing old schedules/reviews/media', async () => {
    const { state, preview } = await setup(), before = await repo.read(state.importId)
    let result = await manage(state, { kind: 'rename', name: 'Neuer Name' })
    expect(activeDeck(result.state).name).toBe('Neuer Name')
    result = await manage(result.state, { kind: 'save-card', cardId: 2, front: '  Geänderte Frage  ', back: 'Andere Antwort' })
    expect(activeCards(result.state).find(row => row.id === 2)?.front).toBe('Geänderte Frage')
    expect(result.state.updates).toEqual([]); expect(result.state.reviews).toEqual([])
    result = await manage(result.state, { kind: 'save-card', front: 'Neue Frage', back: 'Neue Antwort' })
    expect(activeCards(result.state)).toHaveLength(4)
    const current = (await repo.readCurrent(state.importId))!.backup
    expect(current.reviews).toEqual(preview.backup.reviews); expect(current.media).toEqual(preview.backup.media)
    expect(current.schedules.filter(row => row.cardId <= 4)).toEqual(preview.backup.schedules)
    expect(current.schedules.find(row => row.cardId === 5)).toMatchObject({ state: 0, reps: 0, introducedAt: null })
    expect(await repo.read(state.importId)).toEqual(before)
    await repo.validateCurrent(state.importId)
    const made = await repo.createDeck('Vokabeln', 'sprache')
    expect(activeSettings(await repo.readLearning(made.importId, made.deckId)).newCardsPerDay).toBe(5)
  })
  it('changes settings through the native validator without touching a single schedule or Focus plan', async () => {
    const { state, preview } = await setup()
    const expected = validateDeckPlanForm(1, form, new Date())
    expect(expected.ok).toBe(true)
    const changed = await manage(state, { kind: 'settings', form })
    expect(activeSettings(changed.state)).toMatchObject({ newCardsPerDay: 12, extraNewToday: 3, minutesPerStudyDay: 25, dailyGoalOverride: 7 })
    expect((await repo.readCurrent(state.importId))!.backup.schedules).toEqual(preview.backup.schedules)
    await expect(manage(changed.state, { kind: 'settings', form: { ...form, newCardsPerDay: '-1' } })).rejects.toThrow()
    expect(learningPlan(changed.state, Date.now()).effectiveNewLimit).toBe(15)
  })
  it('hides and restores cards/decks including learned states without recycling old IDs', async () => {
    const { state, preview } = await setup()
    let next = (await manage(state, { kind: 'delete-card', cardId: 3 })).state
    expect((await repo.readCurrent(state.importId))!.backup.cards.some(row => row.id === 3)).toBe(false)
    await repo.validateCurrent(state.importId)
    next = (await manage(next, { kind: 'save-card', front: 'Extra', back: 'Antwort' })).state
    expect(next.addedCards?.[0].id).toBe(5)
    next = (await manage(next, { kind: 'restore-card', cardId: 3 })).state
    expect((await repo.readCurrent(state.importId))!.backup.schedules.find(row => row.cardId === 3)).toEqual(preview.backup.schedules[2])
    next = (await manage(next, { kind: 'delete-deck' })).state
    expect((await repo.readCurrent(state.importId))!.backup.decks.some(row => row.id === 1)).toBe(false)
    next = (await manage(next, { kind: 'restore-deck' })).state
    expect(activeCards(next)).toHaveLength(4)
    expect((await repo.readCurrent(state.importId))!.backup.reviews).toEqual(preview.backup.reviews)
  })
  it('uses the native CSV parser and duplicate identity before AND inside the committing transaction', async () => {
    const { state } = await setup(), table = readDelimitedTable('Front;Back\nNeu;Antwort\nNeu;Antwort\n;Kaputt', 'cards.csv').table!
    const preview = analyzeImport(table, 0, 1, new Set())
    expect(preview).toMatchObject({ valid: 1, duplicatesInFile: 1, invalid: 1 })
    let next = (await manage(state, { kind: 'import-cards', cards: preview.cardsToInsert, media: [] })).state
    expect(next.addedCards).toHaveLength(1)
    const repeat = await manage(next, { kind: 'import-cards', cards: preview.cardsToInsert, media: [] })
    expect(repeat.inserted).toBe(0); expect(repeat.state.addedCards).toHaveLength(1)
    const current = (await repo.readCurrent(state.importId))!.backup
    expect(duplicateReport(repeat.state, current).groups).toBe(0)
  })
  it('aborts a missing-media card or an active HTML edit as a whole', async () => {
    const { state } = await setup()
    await expect(manage(state, { kind: 'save-card', front: '<img src="missing.png">', back: 'A' })).rejects.toThrow('fehlen')
    await expect(manage(state, { kind: 'save-card', cardId: 2, front: '<script>bad</script>', back: 'A' })).rejects.toThrow()
    expect(await repo.readLearning(state.importId, 1)).toEqual(state)
  })
  it('rolls back edits AND the safety snapshot when quota fails', async () => {
    const { state } = await setup(), put = IDBObjectStore.prototype.put
    const spy = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function(this: IDBObjectStore, ...args: Parameters<typeof put>) {
      if (this.name === 'learning') throw new DOMException('Full', 'QuotaExceededError'); return put.apply(this,args)
    })
    await expect(manage(state, { kind: 'rename', name: 'Must not persist' })).rejects.toThrow('zurückgerollt')
    spy.mockRestore(); expect(await repo.readLearning(state.importId, 1)).toEqual(state)
    expect(JSON.parse(await repo.exportWorkspace()).stores.safetySnapshots).toEqual([])
  })
  it('saves before edits and roundtrips a complete Focus workspace with live visits, module links and hidden records', async () => {
    const { state } = await setup()
    const next = (await manage(state, { kind: 'delete-card', cardId: 3 })).state
    await repo.setModuleLink({ importId: state.importId, deckId: 1, moduleId: 'module' })
    await repo.studyCommand(state.importId, 1, { kind: 'start', expectedRevision: next.revision, scope: 'new', visitId: 'visit', sourceFlow: true })
    await repo.saveWorkspace(state.importId, 1, 'exam', { phase: 'review', text: 'answer' })
    const source = await repo.exportWorkspace(), checked = await inspectWorkspace(source)
    expect(checked.stores.safetySnapshots).toHaveLength(1)
    const other = new FlashcardsRepository(new IDBFactory())
    await other.importWorkspace(source, checked.digest)
    expect(await other.read(state.importId)).toEqual(await repo.read(state.importId))
    expect(await other.readLearning(state.importId, 1)).toEqual(await repo.readLearning(state.importId, 1))
    expect(await other.readModuleLink(state.importId, 1)).toEqual(await repo.readModuleLink(state.importId, 1))
    await expect(other.importWorkspace(source, checked.digest)).rejects.toThrow('leeren')
  })
  it('rejects altered/incomplete workspace data and confirmation mismatches without replacing anything', async () => {
    const { state } = await setup(), source = await repo.exportWorkspace(), other = new FlashcardsRepository(new IDBFactory())
    await expect(other.importWorkspace(source, 'wrong')).rejects.toThrow('bestätigen')
    const changed = JSON.parse(source); changed.stores.archives[0].backup.schedules[0].dueAt = 0
    await expect(inspectWorkspace(JSON.stringify(changed))).rejects.toThrow('Prüfsumme')
    changed.digest = await workspaceDigest(changed.stores)
    await expect(inspectWorkspace(JSON.stringify(changed))).rejects.toThrow('verändert')
    expect(await other.list()).toEqual([]); expect((await repo.readLearning(state.importId, 1)).revision).toBe(0)
  })
  it('provides read-only history/progress and stable integration keys without any fabricated learning duration', async () => {
    const { state } = await setup(), before = await repo.readLearning(state.importId, 1)
    expect(studyHistory(state).length).toBeGreaterThan(0)
    const a = flashcardsIntegration(state, undefined, Date.now()), b = flashcardsIntegration(state, undefined, Date.now())
    expect(a.activities.map(row => row.sourceKey)).toEqual(b.activities.map(row => row.sourceKey))
    expect(a.activities.every(row => row.durationMinutes === null && !row.automaticTimeBooking)).toBe(true)
    expect(await repo.readLearning(state.importId, 1)).toEqual(before)
  })
  it('uses the native intro/recall and vocabulary verdict without automatically grading FSRS', async () => {
    const { state } = await setup()
    let s = await repo.studyCommand(state.importId, 1, { kind: 'start', expectedRevision: 0, scope: 'new', visitId: 'source', sourceFlow: true })
    expect(s.visit?.phase).toBe('introduce')
    s = await repo.studyCommand(s.importId,1,{kind:'recall',visitId:'source',expectedRevision:s.revision})
    expect(s.visit?.phase).toBe('question'); expect(s.reviews).toHaveLength(0)
    expect(gradeAnswer('GÜNEŞ', 'güneş; Sonne')).toEqual({ status: 'graded', grade: 'correct' })
    s = await repo.studyCommand(s.importId,1,{kind:'reveal',visitId:'source',expectedRevision:s.revision,answer:'frei formuliert'})
    expect(s.visit?.answer).toBe('frei formuliert'); expect(s.reviews).toHaveLength(0)
  })
  it('supports belegte legacy JSON versions while retaining exact original source', async () => {
    const legacy = backupFixture() as unknown as Record<string, unknown>; legacy.version = 1
    delete legacy.studySessions; delete legacy.media; delete legacy.cardMedia
    const cards = legacy.cards as { front: string; topic?: string|null }[]; cards[0].front = 'Kraft'
    for (const card of cards) delete card.topic
    for (const review of legacy.reviews as Record<string,unknown>[]) delete review.studySessionId
    const source = JSON.stringify(legacy), parsed = await inspectBackup('legacy.json', source)
    expect(parsed.source).toBe(source); expect(parsed.originalVersion).toBe(1); expect(parsed.backup.version).toBe(3)
    expect(parsed.backup.cards[0].topic).toBeNull(); expect(parsed.backup.reviews.every(row => row.studySessionId === null)).toBe(true)
  })
  it('preserves the original APKG limitations and ZIP protections', async () => {
    expect(() => inspectApkg(new Map([['collection.anki21b',new Uint8Array([1])]]))).toThrow('collection.anki21b')
    expect(() => unzipApkg(zipTestArchive({ '../unsafe': new Uint8Array([1]) }))).toThrow('Dateipfad')
    const preview = await readAnkiCollection({ get: async () => ({ models: JSON.stringify({ 1: { type: 0, flds: [{name:'F'},{name:'B'}], tmpls:[{qfmt:'{{F}}',afmt:'{{FrontSide}}<hr>{{B}}'}] } }), decks: JSON.stringify({ 1:{name:'Root::Topic'} }) }), all: async sql => sql.includes('notes') ? [{id:1,mid:1,flds:'Frage\u001fAntwort'}] : [{nid:1,did:1,ord:0}] }, new Map())
    expect(preview).toMatchObject({ found:1, valid:1, invalid:0 }); expect(preview.cards[0]).toMatchObject({front:'Frage',back:'Antwort',topic:'Root::Topic'})
  })
  it('prevents a second browser tab from overwriting an exam draft', async () => {
    const { state } = await setup()
    const version = await repo.saveWorkspace(state.importId, 1, 'exam', { answer: 'First' }, 0)
    expect(version).toBe(1)
    await expect(repo.saveWorkspace(state.importId, 1, 'exam', { answer: 'Stale' }, 0)).rejects.toThrow('anderen Tab')
    expect((await repo.readWorkspaceRecord<{answer:string}>(state.importId,1,'exam')).value?.answer).toBe('First')
  })
  it('rejects unsafe restored counters even if a new checksum was attached', async () => {
    await setup()
    const raw = JSON.parse(await repo.exportWorkspace()), archive = raw.stores.archives[0]
    raw.stores.learningCounters.push({ importId: archive.fingerprint, reviewId: 'bad', sessionId: 0 })
    raw.digest = await workspaceDigest(raw.stores)
    await expect(inspectWorkspace(JSON.stringify(raw))).rejects.toThrow('ID-Zähler')
  })
  it('exports every active source as one valid mobile v3 backup with remapped references and unchanged FSRS values', async () => {
    const { state, preview } = await setup(), before=await repo.read(state.importId)
    const added=await repo.createDeck('Weitere Quelle','sprache'), deck=await repo.readLearning(added.importId,added.deckId)
    await manage(deck,{kind:'save-card',front:'Neu',back:'Antwort'})
    const output=await inspectBackup('all.json',await repo.exportMobileAll())
    expect(output.backup.decks).toHaveLength(3);expect(output.backup.cards).toHaveLength(5)
    expect(output.backup.reviews).toHaveLength(5);expect(output.backup.studySessions).toHaveLength(2)
    expect(output.backup.schedules.filter(row=>row.stability===3.141592653589793).map(row=>row.stability)).toHaveLength(3)
    expect(output.backup.reviews.map(row=>row.reviewedAt).sort()).toEqual(preview.backup.reviews.map(row=>row.reviewedAt).sort())
    expect(new Set(output.backup.cards.map(row=>row.id)).size).toBe(5)
    expect(await repo.read(state.importId)).toEqual(before)
  })
  it('deduplicates concurrently imported images across two decks in the same source', async () => {
    const {state}=await setup(), second=await repo.readLearning(state.importId,2)
    const dataBase64='R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'
    const media={id:1,originalName:'shared.gif',mimeType:'image/gif',dataBase64,storageName:storageNameFor(decodeBase64(dataBase64)!,'gif')}
    await Promise.all([state,second].map(s=>manage(s,{kind:'import-cards',cards:[{front:`Frage ${s.deckId}<img src="shared.gif">`,back:'Antwort',images:[{name:'shared.gif',side:'front',fingerprint:media.storageName}]}],media:[media]})))
    const current=(await repo.readCurrent(state.importId))!.backup
    expect(current.media.filter(file=>file.storageName===media.storageName)).toHaveLength(1)
    await repo.validateCurrent(state.importId)
  })
  it('upgrades an already learned v2 database without changing any saved Focus rating or schedule', async () => {
    const {state,preview}=await setup(), now=Date.now()
    let ids={importId:state.importId,reviewId:state.base.maxReviewId,sessionId:state.base.maxSessionId}
    let learned=applyStudyCommand(state,{kind:'start',expectedRevision:0,visitId:'old-visit',scope:'new'},now,ids).state
    learned=applyStudyCommand(learned,{kind:'reveal',expectedRevision:learned.revision,visitId:'old-visit'},now,ids).state
    const rated=applyStudyCommand(learned,{kind:'rate',expectedRevision:learned.revision,visitId:'old-visit',actionId:'old-rating',cardId:1,rating:3},now,ids)
    learned=rated.state;ids=rated.counters
    delete learned.visit!.sourceFlow;delete learned.visit!.answer
    const oldFactory=new IDBFactory(),importedAt=new Date(now).toISOString(),archive={...preview,importedAt}
    await new Promise<void>((resolve,reject)=>{const request=oldFactory.open('focus-flashcards-v1',2)
      request.onupgradeneeded=()=>{const db=request.result
        db.createObjectStore('archives',{keyPath:'fingerprint'}).add(archive)
        db.createObjectStore('imports',{keyPath:'id'}).add(summarize(preview,importedAt))
        db.createObjectStore('moduleLinks',{keyPath:['importId','deckId']})
        const store=db.createObjectStore('learning',{keyPath:['importId','deckId']});store.createIndex('byImport','importId');store.add(learned)
        db.createObjectStore('learningCounters',{keyPath:'importId'}).add(ids)
      };request.onerror=()=>reject(request.error);request.onsuccess=()=>{request.result.close();resolve()}
    })
    const upgraded=new FlashcardsRepository(oldFactory)
    expect(await upgraded.readLearning(state.importId,1)).toEqual(learned)
    expect(await upgraded.read(state.importId)).toEqual(archive)
    const current=(await upgraded.readCurrent(state.importId))!.backup
    expect(current.reviews).toHaveLength(preview.backup.reviews.length+1)
    expect(current.schedules.find(row=>row.cardId===1)).toEqual(learned.updates[0])
    await upgraded.validateCurrent(state.importId)
  })
})
