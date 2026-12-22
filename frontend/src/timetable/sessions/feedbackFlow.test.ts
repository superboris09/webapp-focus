import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { ModuleContext } from '../../modules/ModuleProvider'
import { LearningActivityContext } from '../learning-activity/LearningActivityContext'
import { previewFixture } from '../planning/previewFixtures'
import { id } from '../planning/engine/fixtures'
import FeedbackFlow from './FeedbackFlow'
import { beginFeedbackFlow, feedbackFlowReducer } from './feedbackFlowState'
import { StudySessionService } from './service'
import { buildSessionCommand, createSessionDraft, SessionSubmission } from './editor'
import { LocalStorageLearningActivityRepository } from '../learning-activity/LocalStorageLearningActivityRepository'
import { resetLanguageForTests } from '../../i18n/language'

beforeEach(() => resetLanguageForTests('de'))
afterEach(() => resetLanguageForTests('en'))

const now = '2026-11-11T12:00:00.000Z'
async function setup() {
  const c = await previewFixture(true)
  const blocks = []
  for (let index = 0; index < 3; index++) blocks.push(await c.sources.blocks.create({ moduleId: id(1), date: '2026-11-09', startTime: `${9 + index}:00`.padStart(5, '0'), endTime: `${10 + index}:00`, goal: '' }))
  const store = c.blockRepository.activityStore
  const service = new StudySessionService(store, { now: () => now, moduleIds: async () => c.sources.modules.getSnapshot().modules.map(module => module.id) })
  c.storage.setItem.mockClear()
  return { ...c, blocks, store, service }
}
describe('Einzelrückmeldungen über den unveränderten Session-Service', () => {
  it('zeigt genau ein Formular mit vier Ergebnissen und schreibt beim Öffnen nichts', async () => {
    const c = await setup(), before = new Map(c.data)
    const html = renderToStaticMarkup(createElement(ModuleContext.Provider, { value: c.sources.modules }, createElement(LearningActivityContext.Provider, { value: c.store }, createElement(FeedbackFlow, { blocks: c.blocks, onClose() {} }))))
    expect(html.match(/<form /g)).toHaveLength(1)
    expect(html.match(/type="radio"/g)).toHaveLength(4)
    for (const text of ['Einheit 1 von 3', 'Überspringen', 'Zurück', 'Speichern und weiter', 'Geplant:', '09:00–10:00']) expect(html).toContain(text)
    expect(html).not.toContain('Ursprünglich geplant:')
    const actions = html.match(/<div class="session-save-actions"[\s\S]*?<\/div>/)?.[0] ?? ''
    for (const label of ['Zurück', 'Überspringen', 'Speichern und weiter']) expect(actions).toContain(label)
    expect(actions).toContain('type="submit"')
    expect(actions).toContain('type="button"')
    expect(html.match(/>Überspringen<\/button>/g)).toHaveLength(1)
    expect(c.data).toEqual(before); expect(c.storage.setItem).not.toHaveBeenCalled()
  })
  it.each(['completed', 'partial', 'skipped', 'changed'] as const)('speichert nur die bestätigte Einheit mit %s und erhält V3 und Historie', async outcome => {
    const c = await setup(), state = beginFeedbackFlow(c.blocks.map(block => block.id)), before = await c.blockRepository.activityRepository.load()
    const draft = createSessionDraft(undefined, c.blocks[0], c.blocks[0].date)
    draft.outcome = outcome
    if (outcome !== 'skipped') draft.allocations[0].minutes = '25'
    if (outcome === 'changed') draft.allocations[0].moduleId = id(2)
    if (outcome === 'completed') {
      draft.allocations[0].minutes = ''
      expect(() => buildSessionCommand(draft, { block: c.blocks[0], now, timeZone: 'Europe/Berlin' })).toThrow('Minuten')
      draft.allocations[0].minutes = '25'
    }
    await c.service.record(buildSessionCommand(draft, { block: c.blocks[0], now, timeZone: 'Europe/Berlin' }), before.revision)
    const next = feedbackFlowReducer(state, { type: 'saved', id: c.blocks[0].id })
    expect(next.index).toBe(1)
    const restored = await new LocalStorageLearningActivityRepository({ storage: c.storage }).load()
    expect(restored.blocks).toEqual(before.blocks)
    expect(restored.sessions).toHaveLength(1)
    expect(restored.sessionHistory).toHaveLength(1)
    expect(restored.sessions[0].outcome).toBe(outcome)
    expect(restored.sessions[0].allocations.reduce((sum, part) => sum + part.minutes, 0)).toBe(outcome === 'skipped' ? 0 : 25)
    if (outcome === 'skipped') expect(restored.sessions[0].feedback?.understanding ?? null).toBeNull()
  })
  it('behält den Schritt und alle Daten bei Schreibfehlern und erlaubt idempotentes Wiederholen', async () => {
    const c = await setup(), state = beginFeedbackFlow(c.blocks.map(block => block.id)), before = new Map(c.data)
    const input = createSessionDraft(undefined, c.blocks[0], c.blocks[0].date); input.outcome = 'skipped'
    const submission = new SessionSubmission(), options = { block: c.blocks[0], now, timeZone: 'Europe/Berlin' }
    const command = submission.prepare(input, options), revision = c.store.getSnapshot().document!.revision
    c.storage.setItem.mockImplementationOnce(() => { throw new Error('QuotaExceededError') })
    await expect(c.service.record(command, revision)).rejects.toThrow()
    expect(state.index).toBe(0); expect(state.savedIds).toEqual([]); expect(c.data).toEqual(before)
    await c.service.record(submission.prepare(input, options), revision)
    expect((await c.service.record(command, revision)).alreadyApplied).toBe(true)
    expect(c.store.getSnapshot().document!.sessions).toHaveLength(1)
    expect(c.store.getSnapshot().document!.sessionHistory).toHaveLength(1)
  })
})
