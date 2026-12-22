import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { previewFixture } from './planning/previewFixtures'
import { persistenceFixture, reportNow, reportInput } from './review/testFixtures'
import { createCarryoverPreview, confirmCarryover } from './review/service'
import { carryoverStatus } from './review/carryoverStatus'
import { weeklyReport } from './review/report'
import WeeklyReviewPanel from './review/WeeklyReviewPanel'
import { createPreview } from './planning/preview'
import { LocalStorageLearningActivityRepository } from './learning-activity/LocalStorageLearningActivityRepository'
import { StudySessionService } from './sessions/service'
import { createSessionDraft, buildSessionCommand } from './sessions/editor'
import { id } from './planning/engine/fixtures'
import { resetLanguageForTests } from '../i18n/language'

beforeEach(() => resetLanguageForTests('de'))
afterEach(() => resetLanguageForTests('en'))

const callbacks = { onOpen() {}, onConfirm() {}, onDiscard() {}, onCapture() {}, onPrevious() {}, onNext() {}, onMissing() {} }

describe('UX-Abschluss: vollständige Abläufe mit echten Stores und Services', () => {
  it('erstellt und bearbeitet einen Block, erfasst und korrigiert Leistung und liest dieselben V3-Daten erneut', async () => {
    const c = await previewFixture()
    const protectedData = new Map(c.data)
    const block = await c.sources.blocks.create({ moduleId: id(1), date: '2026-11-09', startTime: '09:00', endTime: '10:00', goal: 'Übung 1' })
    const edited = await c.sources.blocks.update(block.id, { ...block, goal: 'Übung 1 und 2' })
    const store = c.blockRepository.activityStore, service = new StudySessionService(store, {
      moduleIds: async () => c.sources.modules.getSnapshot().modules.map(module => module.id), now: () => '2026-11-09T10:02:00.000Z',
    })
    const now = '2026-11-09T10:00:00.000Z'
    const draft = createSessionDraft(undefined, edited, edited.date)
    expect(draft.allocations[0].minutes).toBe('')
    draft.outcome = 'completed'; draft.allocations[0].minutes = '25'
    await service.record(buildSessionCommand(draft, { block: edited, now, timeZone: 'Europe/Berlin' }), store.getSnapshot().document!.revision)
    const first = store.getSnapshot().document!.sessions[0]
    const correction = createSessionDraft(first, undefined, edited.date)
    correction.outcome = 'partial'; correction.allocations[0].minutes = '15'
    await service.record(buildSessionCommand(correction, { existing: first, now: '2026-11-09T10:01:00.000Z', timeZone: 'Europe/Berlin' }), store.getSnapshot().document!.revision)
    const restored = await new LocalStorageLearningActivityRepository({ storage: c.storage }).load()
    expect(restored.blocks).toEqual([edited])
    expect(restored.sessions).toHaveLength(1)
    expect(restored.sessions[0]).toMatchObject({ revision: 2, outcome: 'partial', allocations: [{ minutes: 15 }] })
    expect(restored.sessionHistory.map(entry => entry.session.allocations[0].minutes)).toEqual([25, 15])
    for (const [key, value] of protectedData) if (!key.includes('learningBlocks')) expect(c.data.get(key)).toBe(value)
  })
  it('trennt Empfehlung, bestätigte Zusatzzeit und echte Planübernahme auch nach erneutem Laden', async () => {
    const c = await persistenceFixture(), before = await c.root.load()
    const recommendation = createCarryoverPreview(await c.acceptanceReader.read(), '2026-11-02', reportNow, id(990))
    const render = (preview: typeof recommendation | null, confirmed = carryoverStatus(c.store.getSnapshot().document, '2026-11-02')) => renderToStaticMarkup(createElement(WeeklyReviewPanel, {
      ...callbacks, report: weeklyReport({ ...reportInput(), document: c.store.getSnapshot().document! }), recommendation, preview, confirmed,
      busy: false, ready: true, stale: false, error: '', success: '',
    }))
    expect(render(null)).toContain('Empfehlung · noch nicht bestätigt')
    expect(render(recommendation)).toContain('Vorschau · noch nicht bestätigt')
    expect(c.storage.setItem).not.toHaveBeenCalled()
    await confirmCarryover(c.store, recommendation, { reader: c.acceptanceReader, now: () => reportNow })
    const consent = await new LocalStorageLearningActivityRepository({ storage: c.storage }).load()
    expect(consent.blocks).toEqual(before.blocks)
    expect(consent.sessions).toEqual(before.sessions)
    expect(carryoverStatus(consent, '2026-11-02')).toMatchObject({ minutes: 60, calendarBlockCount: 0 })
    expect(render(null)).toContain('Zusatzzeit bestätigt')
    expect(render(null)).not.toContain('Vorschlag für nächste Woche ansehen')
    expect(render(null)).toContain('Noch keine spätere Planübernahme sichtbar')
    c.acceptanceClock.instant = '2026-11-09T07:01:00.000Z'
    const proposal = createPreview(c.sources, '2026-11-09', c.acceptanceClock.instant, 'plan/ux-completion')
    const raw = new Map(c.data)
    expect(proposal.plan.blocks.length).toBeGreaterThan(0)
    expect(c.data).toEqual(raw)
    await c.sources.blocks.acceptPlan({ preview: proposal, externalEpoch: 0 })
    const restored = await new LocalStorageLearningActivityRepository({ storage: c.storage }).load()
    const status = carryoverStatus(restored, '2026-11-02')!
    expect(status.calendarBlockCount).toBeGreaterThan(0)
    expect(restored.sessionHistory).toEqual(before.sessionHistory)
    expect(restored.carryoverReceipts).toEqual(consent.carryoverReceipts)
    expect(restored.weeklyGoalSnapshots[0]).toEqual(before.weeklyGoalSnapshots[0])
    expect(render(null, status)).toContain('danach separat übernommen')
    const later = structuredClone(restored)
    later.blocks = later.blocks.filter(block => block.source !== 'planner')
    expect(carryoverStatus(later, '2026-11-02')!.calendarBlockCount).toBe(0)
    const equalTime = structuredClone(restored)
    equalTime.acceptedPlans.forEach(plan => { plan.acceptedAt = reportNow })
    expect(carryoverStatus(equalTime, '2026-11-02')!.calendarBlockCount).toBe(0)
  })
})
