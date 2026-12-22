import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi, beforeEach } from 'vitest'
import { ModuleContext } from '../../modules/ModuleProvider'
import { ModuleStore } from '../../modules/module.store'
import { ModuleService } from '../../modules/module.service'
import { LocalStorageModuleRepository } from '../../modules/localStorageModuleRepository'
import { LearningBlockContext } from '../learning-blocks/LearningBlockProvider'
import { LocalStorageLearningBlockRepository, LEARNING_BLOCK_STORAGE_KEY } from '../learning-blocks/repository'
import { LearningBlockStore } from '../learning-blocks/store'
import { LearningBlockService } from '../learning-blocks/service'
import { LearningActivityContext } from '../learning-activity/LearningActivityContext'
import { ActivityRevisionConflictError } from '../learning-activity/errors'
import { WeekCalendar } from '../learning-blocks/WeekCalendar'
import LearningBlockDetails from '../learning-blocks/LearningBlockDetails'
import SessionForm from './SessionForm'
import SessionHistory from './SessionHistory'
import SessionSummary from './SessionSummary'
import SessionHistoryDetails from './SessionHistoryDetails'
import { buildSessionCommand, changeSessionOutcome, createSessionDraft, resolveSessionBaseline, SessionSubmission, statusLabels, understandingLabel } from './editor'
import { applySessionCommand } from './commands'
import { StudySessionService } from './service'
import { sessionStatus } from './selectors'
import { allocation, block, id, now, session } from './fixtures'
import type { SessionOutcome } from './types'
import { resetLanguageForTests } from '../../i18n/language'

beforeEach(() => resetLanguageForTests('de'))
afterEach(() => resetLanguageForTests('en'))

afterEach(() => vi.useRealTimers())

async function setup(version: 1 | 2 = 2) {
  vi.useFakeTimers(); vi.setSystemTime(new Date(now))
  const data = new Map<string, string>()
  const storage = { getItem: (key: string) => data.get(key) ?? null, setItem: vi.fn((key: string, value: string) => { data.set(key, value) }) }
  let sequence = 0
  const modules = new ModuleStore(new ModuleService(new LocalStorageModuleRepository({ storage, createId: () => id(++sequence), now: () => now })))
  await modules.ensureLoaded()
  for (const name of ['Mathematik', 'TM3']) await modules.create({ name, creditPoints: 5, examDate: null, difficulty: 'medium', examAttempt: 1 })
  const original = block(1), { source: _source, ...legacy } = original
  data.set(LEARNING_BLOCK_STORAGE_KEY, JSON.stringify({ version, blocks: [version === 1 ? legacy : original], ...(version === 2 ? { acceptedPlans: [] } : {}) }))
  const repository = new LocalStorageLearningBlockRepository({ storage, now: () => now })
  const blocks = new LearningBlockStore(new LearningBlockService(repository, () => true))
  await blocks.ensureLoaded(); storage.setItem.mockClear()
  const store = repository.activityStore
  const service = new StudySessionService(store, { now: () => now, moduleIds: async () => modules.getSnapshot().modules.map(module => module.id) })
  function render(content: ReactNode) {
    return renderToStaticMarkup(createElement(MemoryRouter, null, createElement(ModuleContext.Provider, { value: modules },
      createElement(LearningBlockContext.Provider, { value: blocks }, createElement(LearningActivityContext.Provider, { value: store }, content)))))
  }
  return { data, storage, modules, repository, blocks, original, store, service, render }
}
function draft(outcome: SessionOutcome = 'partial') {
  const value = createSessionDraft(undefined, block(1), '2026-11-09')
  value.outcome = outcome
  value.allocations[0].minutes = '40'
  if (outcome === 'changed') value.allocations[0].moduleId = id(2)
  return value
}

describe('Session entry view models and persistence workflow', () => {
  it('starts without invented result, learned minutes or understanding', () => {
    const value = createSessionDraft(undefined, block(1), '2026-11-09')
    expect(value).toMatchObject({ outcome: '', understanding: '', note: '', allocations: [{ moduleId: id(1), date: block(1).date, minutes: '' }] })
    expect(() => buildSessionCommand(value, { block: block(1), timeZone: 'Europe/Berlin', now })).toThrow(/wähle/)
    value.outcome = 'completed'
    expect(() => buildSessionCommand(value, { block: block(1), timeZone: 'Europe/Berlin', now })).toThrow(/Minuten/)
  })
  it.each(['completed', 'partial', 'skipped', 'changed'] as const)('records explicitly chosen %s and preserves the planned goal', async outcome => {
    const { service, store, original, blocks } = await setup()
    const command = buildSessionCommand(draft(outcome), { block: original, timeZone: 'Europe/Berlin', now })
    await service.record(command, 0)
    const effective = store.getSnapshot().document!.sessions[0]
    expect(effective).toMatchObject({ outcome, kind: 'planned', planned: { blockId: original.id, goal: original.goal } })
    expect(effective.allocations).toHaveLength(outcome === 'skipped' ? 0 : 1)
    if (outcome !== 'skipped') expect(effective.allocations[0]).toMatchObject({ minutes: 40, moduleId: outcome === 'changed' ? id(2) : id(1) })
    expect(blocks.getSnapshot().blocks).toEqual([original])
  })
  it.each(['completed', 'partial'] as const)('never infers %s from learned minutes', outcome => {
    const value = draft(outcome); value.allocations[0].minutes = outcome === 'completed' ? '1' : '300'
    expect(buildSessionCommand(value, { block: block(1), timeZone: 'Europe/Berlin', now }).session.outcome).toBe(outcome)
  })
  it('ignores hidden learned rows for skipped sessions', () => {
    const value = draft('skipped'); value.allocations[0].minutes = 'invalid'
    expect(buildSessionCommand(value, { block: block(1), timeZone: 'Europe/Berlin', now }).session.allocations).toEqual([])
  })
  it('records spontaneous learning without creating a calendar block or modifying planning/module data', async () => {
    const { service, store, data, original } = await setup()
    data.set('focus.demo.planning', 'unchanged')
    const moduleRaw = data.get('focus.demo.modules')
    const value = createSessionDraft(undefined, undefined, '2026-11-10')
    value.allocations[0].moduleId = id(2); value.allocations[0].minutes = '90'; value.note = 'TM3: Aufgaben 1–4'
    await service.record(buildSessionCommand(value, { timeZone: 'Europe/Berlin', now }), 0)
    expect(store.getSnapshot().document).toMatchObject({ blocks: [original], sessions: [{ kind: 'spontaneous', planned: null, outcome: null, feedback: { note: value.note, moduleProgressPercent: null }, allocations: [{ moduleId: id(2), minutes: 90 }] }] })
    expect(data.get('focus.demo.modules')).toBe(moduleRaw)
    expect(data.get('focus.demo.planning')).toBe('unchanged')
  })
  it.each(['5', '3', '1'])('records optional understanding %s without setting module progress', value => {
    const input = draft(); input.understanding = value; input.note = '  Wiederholen  '
    const feedback = buildSessionCommand(input, { block: block(1), timeZone: 'Europe/Berlin', now }).session.feedback
    expect(feedback).toEqual({ understanding: Number(value), moduleProgressPercent: null, note: 'Wiederholen' })
  })
  it.each(['', '0', '-5', '1.5', 'abc', '1501'])('rejects invalid actual minutes: %s', minutes => {
    const input = draft(); input.allocations[0].minutes = minutes
    expect(() => buildSessionCommand(input, { block: block(1), timeZone: 'Europe/Berlin', now })).toThrow()
  })
  it.each(['missing-module', 'future-date', 'invalid-date', 'changed-to-original', 'too-long-note'] as const)('rejects invalid entry: %s', problem => {
    const input = draft()
    if (problem === 'missing-module') input.allocations[0].moduleId = ''
    if (problem === 'future-date') input.allocations[0].date = '2026-12-01'
    if (problem === 'invalid-date') input.allocations[0].date = '2026-02-30'
    if (problem === 'changed-to-original') input.outcome = 'changed'
    if (problem === 'too-long-note') input.note = 'a'.repeat(1001)
    expect(() => buildSessionCommand(input, { block: block(1), timeZone: 'Europe/Berlin', now })).toThrow()
  })
  it('preserves multiple allocations and their existing feedback/task/material references on correction', () => {
    const original = session()
    original.allocations = [allocation(1, { taskId: 'task/1', materialId: 'material/1', feedback: { understanding: 4, moduleProgressPercent: 20, note: 'vorher' } }), allocation(2, { moduleId: id(2) })]
    const input = createSessionDraft(original, undefined, '2026-11-11')
    const corrected = buildSessionCommand(input, { existing: original, timeZone: 'UTC', now })
    expect(corrected.session.allocations).toEqual(original.allocations)
    expect(corrected.session.planned).toEqual(original.planned)
    expect(corrected.session).toMatchObject({ id: original.id, createdAt: original.createdAt, revision: 2 })
  })
  it('preserves exact intervals unless explicitly replaced by minutes', () => {
    const original = session()
    original.allocations = [allocation(1, { startedAt: '2026-11-09T08:00:00.000Z', endedAt: '2026-11-09T08:40:00.000Z' })]
    const input = createSessionDraft(original, undefined, '2026-11-11')
    expect(input.allocations[0].minutesOnly).toBe(false)
    expect(buildSessionCommand(input, { existing: original, timeZone: 'UTC', now }).session.allocations[0]).toEqual(original.allocations[0])
    input.allocations[0].minutesOnly = true; input.allocations[0].minutes = '20'
    expect(buildSessionCommand(input, { existing: original, timeZone: 'UTC', now }).session.allocations[0]).toMatchObject({ minutes: 20, startedAt: null, endedAt: null })
  })
  it('corrects effective minutes without double counting and keeps the original snapshot after editing/deleting a block', async () => {
    const { service, blocks, store, original } = await setup()
    await service.record(buildSessionCommand(draft(), { block: original, timeZone: 'Europe/Berlin', now }), 0)
    const first = store.getSnapshot().document!.sessions[0]
    await blocks.update(original.id, { ...original, goal: 'new planned goal' })
    await blocks.remove(original.id)
    const input = createSessionDraft(first, undefined, '2026-11-11'); input.allocations[0].minutes = '20'
    await service.record(buildSessionCommand(input, { existing: first, timeZone: 'UTC', now }), 3)
    const current = store.getSnapshot().document!
    expect(current.sessions).toHaveLength(1)
    expect(current.sessions[0].allocations.reduce((sum, part) => sum + part.minutes, 0)).toBe(20)
    expect(current.sessions[0].planned).toEqual(first.planned)
    expect(current.sessionHistory).toHaveLength(2)
  })
  it('retains draft and command identity on failed storage and makes unchanged retries idempotent', async () => {
    const { service, original, storage, data, store } = await setup(1)
    const submission = new SessionSubmission(), input = draft(), before = data.get(LEARNING_BLOCK_STORAGE_KEY)
    const first = submission.prepare(input, { block: original, timeZone: 'Europe/Berlin', now })
    storage.setItem.mockImplementationOnce(() => { throw new Error('QuotaExceededError') })
    await expect(service.record(first, 0)).rejects.toThrow(/gespeichert/)
    expect(data.get(LEARNING_BLOCK_STORAGE_KEY)).toBe(before)
    expect(input.allocations[0].minutes).toBe('40')
    const retry = submission.prepare(input, { block: original, timeZone: 'Europe/Berlin', now: '2026-11-11T12:01:00.000Z' })
    expect(retry).toEqual(first)
    await service.record(retry, 0)
    expect((await service.record(retry, 0)).alreadyApplied).toBe(true)
    expect(store.getSnapshot().document!.sessions).toHaveLength(1)
    expect(store.getSnapshot().document!.blocks).toEqual([original])
  })
  it('rejects stale feedback, then permits an explicitly reviewed correction without losing the entered draft', async () => {
    const { service, original, store } = await setup()
    const submission = new SessionSubmission(), input = draft()
    const old = submission.prepare(input, { block: original, timeZone: 'Europe/Berlin', now })
    await service.record(buildSessionCommand(draft('completed'), { block: original, timeZone: 'Europe/Berlin', now }), 0)
    await expect(service.record(old, 0)).rejects.toBeInstanceOf(ActivityRevisionConflictError)
    await store.reload()
    const fresh = store.getSnapshot().document!
    expect(resolveSessionBaseline(fresh, undefined, original.id).existing).toEqual(fresh.sessions[0])
    submission.reset()
    input.allocations[0].minutes = '25'
    await service.record(submission.prepare(input, { existing: fresh.sessions[0], timeZone: 'Europe/Berlin', now }), fresh.revision)
    expect(store.getSnapshot().document!.sessions[0]).toMatchObject({ revision: 2, outcome: 'partial', allocations: [{ minutes: 25 }] })
  })
  it('never converts unavailable planned feedback into a spontaneous session while resolving conflicts', async () => {
    const { store, original } = await setup()
    const current = structuredClone(store.getSnapshot().document!)
    current.blocks = []
    expect(() => resolveSessionBaseline(current, undefined, original.id)).toThrow(/Lernblock ist nicht mehr verfügbar/)
    expect(() => resolveSessionBaseline(current, session(), original.id)).toThrow(/Rückmeldung ist nicht mehr verfügbar/)
    expect(resolveSessionBaseline(current, undefined)).toEqual({ existing: undefined, block: undefined, revision: 0 })
  })
})

describe('Session rendering in timetable, history and entry form', () => {
  it('keeps the selected history summary concise and all original versions closed', async () => {
    const { render, modules } = await setup()
    const original = session(), corrected = { ...original, revision: 2, allocations: [allocation(1, { minutes: 25 })] }
    const history = [{ session: original, documentRevision: 1 }, { session: corrected, documentRevision: 2 }]
    const before = JSON.stringify(history)
    const html = render(createElement(SessionHistoryDetails, { session: corrected, history, modules: modules.getSnapshot().modules, onClose() {} }))
    const summary = html.slice(0, html.indexOf('<h4>'))
    expect(summary).toContain('25 Minuten')
    expect(summary).not.toContain('Ursprünglich geplant:')
    expect(summary).not.toContain('Keine Einschätzung')
    expect(html).toContain('40 → 25')
    expect(html.match(/<details>/g)).toHaveLength(2)
    expect(html).not.toMatch(/<details[^>]*\sopen/)
    expect(html).toContain('documentRevision')
    expect(JSON.stringify(history)).toBe(before)
  })
  it('zeigt eine begrenzte, eingeklappte Historie und behält alle gespeicherten Einheiten und Fassungen', async () => {
    const { service, store, render, data } = await setup()
    for (let index = 0; index < 7; index++) {
      const input = createSessionDraft(undefined, undefined, '2026-11-10')
      input.allocations[0].moduleId = id(1); input.allocations[0].minutes = String(index + 1)
      await service.record(buildSessionCommand(input, { timeZone: 'Europe/Berlin', now }), store.getSnapshot().document!.revision)
    }
    const before = new Map(data)
    const html = render(createElement(SessionHistory))
    expect(html.match(/class="history-row"/g)).toHaveLength(5)
    expect(html).not.toContain('<details class="session-entry"')
    expect(html).toContain('5 von 7 Lerneinheiten')
    expect(html).toContain('Alle anzeigen')
    expect(html).not.toContain('Korrekturhistorie')
    expect(html).toContain('Details</button>')
    expect(html).toContain('Rückmeldung korrigieren')
    expect(store.getSnapshot().document!.sessions).toHaveLength(7)
    expect(store.getSnapshot().document!.sessionHistory).toHaveLength(7)
    expect(data).toEqual(before)
  })
  it('keeps known allocation fields collapsed while preserving editable minutes and radio selection', async () => {
    const { render } = await setup()
    const html = render(createElement(SessionForm, { existing: session('partial'), timeZone: 'Europe/Berlin', onSaved() {}, onCancel() {} }))
    expect(html).toContain('<details class="session-allocation-options">')
    expect(html).toContain('Modul oder Lerndatum ändern')
    expect(html).toContain('value="40"')
    expect(html.match(/<input[^>]*value="partial"[^>]*>/)?.[0]).toContain('checked=""')
    expect(html.match(/type="radio"/g)).toHaveLength(4)
    expect(html).toContain('Weitere Lernanteile')
  })
  it('opens the necessary module selection when another module was learned', async () => {
    const { render } = await setup()
    const html = render(createElement(SessionForm, { existing: session('changed'), onSaved() {}, onCancel() {} }))
    expect(html).toContain('<details class="session-allocation-options" open="">')
    expect(html).toContain('Tatsächlich gelerntes Modul')
    expect(html.match(/<input[^>]*value="changed"[^>]*>/)?.[0]).toContain('checked=""')
  })
  it('offers four direct outcomes before requesting actual minutes, with optional collapsed understanding', async () => {
    const { original, render } = await setup()
    const html = render(createElement(SessionForm, { block: original, timeZone: 'Europe/Berlin', onSaved() {}, onCancel() {} }))
    for (const text of ['Geschafft', 'Teilweise geschafft', 'Nicht gelernt', 'Anderes Modul gelernt', 'Ursprünglich geplant', '60 Minuten', 'Verständnis und Notiz (optional)', 'Gut verstanden', 'Teilweise verstanden', 'Kaum verstanden', 'Rückmeldung speichern']) expect(html).toContain(text)
    expect(html.match(/type="radio"/g)).toHaveLength(4)
    expect(html).not.toContain('Tatsächlich gelernt (Minuten)')
    expect(html).toContain('<details class="session-optional">')
    expect(html).not.toContain('moduleProgressPercent')
  })
  it('renders skipped feedback without an actual minutes field and remains correctable', async () => {
    const { render } = await setup()
    const html = render(createElement(SessionForm, { existing: session('skipped'), onSaved() {}, onCancel() {} }))
    expect(html).toContain('Es werden keine geleisteten Lernminuten gespeichert.')
    expect(html).not.toContain('type="number"')
    expect(html).toContain('Korrektur speichern')
  })
  it('offers spontaneous entry fields without a fictitious planned snapshot or outcome', async () => {
    const { render } = await setup()
    const html = render(createElement(SessionForm, { timeZone: 'Europe/Berlin', onSaved() {}, onCancel() {} }))
    for (const text of ['Spontanes Lernen erfassen', 'Tatsächlich gelerntes Modul', 'Tatsächliches Lerndatum', 'Lernziel oder Notiz']) expect(html).toContain(text)
    expect(html).not.toContain('Ursprünglich geplant')
    expect(html).not.toContain('Wie lief die Lerneinheit?')
  })
  it.each([
    ['2026-11-09T07:59:59.000Z', 'Geplant'], ['2026-11-09T08:00:00.000Z', 'Laufend'],
    ['2026-11-09T08:59:59.000Z', 'Laufend'], ['2026-11-09T09:00:00.000Z', 'Rückmeldung offen'],
  ])('renders text status at explicit instant %s: %s', async (instant, expected) => {
    const { render, original } = await setup()
    const props = { week: '2026-11-09', onWeekChange() {}, today: '2026-11-09', timeZone: 'Europe/Berlin', planningInstant: instant }
    expect(statusLabels[sessionStatus(original, [], instant, props.timeZone)]).toBe(expected)
    expect(render(createElement(WeekCalendar, props))).toContain(`Status: ${expected}`)
    const html = render(createElement(LearningBlockDetails, { block: original, onEdit() {}, onClose() {}, timeZone: props.timeZone, planningInstant: instant }))
    expect(html).toContain(`Status: ${expected}`)
    expect(html).toContain('Rückmeldung erfassen')
  })
  it.each(['completed', 'partial', 'skipped', 'changed'] as const)('shows saved %s in calendar, details and learning history', async outcome => {
    const { service, original, render, store, modules } = await setup()
    await service.record(buildSessionCommand(draft(outcome), { block: original, timeZone: 'Europe/Berlin', now }), 0)
    expect(render(createElement(WeekCalendar, { week: '2026-11-09', onWeekChange() {}, planningInstant: now, timeZone: 'Europe/Berlin' }))).toContain(`Status: ${statusLabels[outcome]}`)
    const details = render(createElement(LearningBlockDetails, { block: original, onEdit() {}, onClose() {}, planningInstant: now }))
    expect(details).toContain(statusLabels[outcome]); expect(details).toContain('Rückmeldung korrigieren')
    const history = render(createElement(SessionHistory))
    expect(history).toContain(statusLabels[outcome]); expect(history).toContain('Details</button>')
    expect(history).toContain(outcome === 'changed' ? 'TM3' : 'Mathematik')
    const audit = render(createElement(SessionHistoryDetails, { session: store.getSnapshot().document!.sessions[0], history: store.getSnapshot().document!.sessionHistory, modules: modules.getSnapshot().modules, onClose() {} }))
    expect(audit).toContain('Korrekturhistorie')
  })
  it('renders effective learning and accessible revision history after correction and block removal', async () => {
    const { service, store, original, blocks, render, modules } = await setup()
    await service.record(buildSessionCommand(draft(), { block: original, timeZone: 'Europe/Berlin', now }), 0)
    const first = store.getSnapshot().document!.sessions[0]
    const input = createSessionDraft(first, undefined, '2026-11-11'); input.allocations[0].minutes = '15'; input.understanding = '1'; input.note = 'Nochmal üben'
    await service.record(buildSessionCommand(input, { existing: first, timeZone: 'Europe/Berlin', now }), 1)
    await blocks.remove(original.id)
    const html = render(createElement(SessionHistory))
    expect(html).toContain('15 Minuten')
    expect(html).not.toContain('Tatsächlich: 40 Minuten')
    expect(html).toContain('Rückmeldung korrigieren')
    const audit = render(createElement(SessionHistoryDetails, { session: store.getSnapshot().document!.sessions[0], history: store.getSnapshot().document!.sessionHistory, modules: modules.getSnapshot().modules, onClose() {} }))
    for (const text of ['Tatsächlich: 15 Minuten', 'Tatsächlich: 40 Minuten', 'Fassung 1', 'Fassung 2', 'Kaum verstanden', 'Nochmal üben', 'Frühere Fassungen zählen nicht zusätzlich', 'Lernzeit: 40 → 15 Minuten']) expect(audit).toContain(text)
  })
  it('shows spontaneous module/date/minutes and escapes notes as text', async () => {
    const { service, store, render, modules } = await setup()
    const input = createSessionDraft(undefined, undefined, '2026-11-10'); input.allocations[0].moduleId = id(2); input.allocations[0].minutes = '90'; input.note = '<script>alert(1)</script>'
    await service.record(buildSessionCommand(input, { timeZone: 'Europe/Berlin', now }), 0)
    const html = render(createElement(SessionSummary, { session: store.getSnapshot().document!.sessions[0], modules: modules.getSnapshot().modules }))
    for (const text of ['Spontan gelernt', 'TM3', '10.11.2026', '90 Minuten', '&lt;script&gt;']) expect(html).toContain(text)
    expect(html).not.toContain('<script>')
  })
  it('keeps unknown feedback distinct and offers entry from empty history', async () => {
    const { render } = await setup()
    expect(understandingLabel(null)).toBe('Keine Einschätzung')
    const html = render(createElement(SessionHistory))
    expect(html).toContain('Spontanes Lernen erfassen')
    expect(html).toContain('Noch keine Lernleistung erfasst')
    expect(html).toContain('ohne Rückmeldung gelten weiterhin als offen')
  })
})

describe('Skipped sessions cannot receive new understanding feedback', () => {
  it.each(['partial', 'completed', 'changed'] as const)('clears understanding when switching from %s to skipped and does not restore it on switching back', outcome => {
    const original = draft(outcome); original.understanding = '3'; original.note = 'Heute keine Zeit'
    const changed = changeSessionOutcome(original, 'skipped', id(1))
    expect(changed).toMatchObject({ outcome: 'skipped', understanding: '', note: 'Heute keine Zeit' })
    expect(original.understanding).toBe('3')
    expect(changeSessionOutcome(changed, outcome, id(1)).understanding).toBe('')
  })
  it.each(['', 'Heute keine Zeit'])('normalizes stale draft feedback before saving a new skipped session, preserving note: %s', async note => {
    const { service, store, original, render, modules } = await setup()
    const value = draft('skipped'); value.understanding = '3'; value.note = note
    const command = buildSessionCommand(value, { block: original, timeZone: 'Europe/Berlin', now })
    expect(command.session.feedback).toEqual(note ? { understanding: null, moduleProgressPercent: null, note } : null)
    await service.record(command, 0)
    const effective = store.getSnapshot().document!.sessions[0]
    expect(effective.allocations).toEqual([])
    const html = render(createElement(SessionSummary, { session: effective, modules: modules.getSnapshot().modules }))
    expect(html).not.toContain('Teilweise verstanden')
    if (note) expect(html).toContain(note)
  })
  it('rejects contradictory new commands and corrections without writing or losing previous feedback', async () => {
    const { service, store, original, data, storage } = await setup()
    const invalid = buildSessionCommand(draft('skipped'), { block: original, timeZone: 'Europe/Berlin', now })
    invalid.session.feedback = { understanding: 3, moduleProgressPercent: null, note: 'Notiz' }
    const before = data.get(LEARNING_BLOCK_STORAGE_KEY)
    await expect(service.record(invalid, 0)).rejects.toThrow(/keine Verständnisbewertung/)
    expect(data.get(LEARNING_BLOCK_STORAGE_KEY)).toBe(before)
    expect(storage.setItem).not.toHaveBeenCalled()
    await service.record(buildSessionCommand(draft(), { block: original, timeZone: 'Europe/Berlin', now }), 0)
    const previous = store.getSnapshot().document!.sessions[0]
    const corrected = buildSessionCommand(draft('skipped'), { existing: previous, timeZone: 'Europe/Berlin', now })
    corrected.session.feedback = { understanding: 5, moduleProgressPercent: null, note: '' }
    const saved = data.get(LEARNING_BLOCK_STORAGE_KEY)
    await expect(service.record(corrected, 1)).rejects.toThrow(/keine Verständnisbewertung/)
    expect(data.get(LEARNING_BLOCK_STORAGE_KEY)).toBe(saved)
    expect(store.getSnapshot().document!.sessions).toEqual([previous])
  })
  it.each(['completed', 'partial', 'changed'] as const)('corrects %s with understanding to skipped through a normal new revision', async outcome => {
    const { service, store, original } = await setup()
    const value = draft(outcome); value.understanding = '5'
    await service.record(buildSessionCommand(value, { block: original, timeZone: 'Europe/Berlin', now }), 0)
    const previous = store.getSnapshot().document!.sessions[0]
    const correction = changeSessionOutcome(createSessionDraft(previous, undefined, original.date), 'skipped', original.moduleId)
    correction.note = 'Korrektur: nicht gelernt'
    await service.record(buildSessionCommand(correction, { existing: previous, timeZone: 'Europe/Berlin', now }), 1)
    const current = store.getSnapshot().document!
    expect(current.sessions[0]).toMatchObject({ revision: 2, outcome: 'skipped', allocations: [], feedback: { understanding: null, note: correction.note } })
    expect(current.sessionHistory[0].session).toEqual(previous)
    expect(current.sessionHistory[0].session.feedback!.understanding).toBe(5)
  })
  it('loads legacy contradictory skipped feedback unchanged and cleans only its effective revision through a regular correction', async () => {
    const { service, store, original, data, storage, render, modules, blocks } = await setup()
    const legacy = session('skipped')
    legacy.feedback = { understanding: 3, moduleProgressPercent: null, note: 'Alte Notiz' }
    const oldCommand = { commandId: legacy.commandId, expectedRevision: 0, session: legacy }
    const oldState = applySessionCommand({ sessions: [], receipts: [] }, oldCommand, { planningInstant: now }).state
    const raw = JSON.stringify({ ...store.getSnapshot().document!, version: 3, revision: 1, updatedAt: now,
      sessions: oldState.sessions, sessionReceipts: oldState.receipts, sessionHistory: [{ documentRevision: 1, session: legacy }] })
    data.set(LEARNING_BLOCK_STORAGE_KEY, raw)
    await store.reload()
    expect(data.get(LEARNING_BLOCK_STORAGE_KEY)).toBe(raw)
    expect(storage.setItem).not.toHaveBeenCalled()
    expect(store.getSnapshot().document!.sessions[0]).toEqual(legacy)
    expect((await service.record(oldCommand, 0)).alreadyApplied).toBe(true)
    expect(data.get(LEARNING_BLOCK_STORAGE_KEY)).toBe(raw)
    // Unrelated writes must not migrate or sanitize historical feedback either.
    await blocks.update(original.id, { ...original, goal: 'Geändertes Lernziel' })
    expect(store.getSnapshot().document!.sessionHistory[0].session).toEqual(legacy)
    const input = createSessionDraft(store.getSnapshot().document!.sessions[0], undefined, original.date)
    expect(input).toMatchObject({ understanding: '', note: 'Alte Notiz' })
    const form = render(createElement(SessionForm, { existing: legacy, onSaved() {}, onCancel() {} }))
    expect(form).not.toContain('Wie gut hast du es verstanden?')
    expect(form).not.toContain('Teilweise verstanden')
    expect(form).toContain('Notiz (optional)')
    expect(form).toContain('Alte Notiz')
    await service.record(buildSessionCommand(input, { existing: legacy, timeZone: 'Europe/Berlin', now }), 2)
    const current = store.getSnapshot().document!
    expect(current.sessions[0]).toMatchObject({ id: legacy.id, revision: 2, outcome: 'skipped', feedback: { understanding: null, note: 'Alte Notiz' } })
    expect(current.sessionHistory[0].session).toEqual(legacy)
    expect(current.sessionReceipts[0]).toEqual(oldState.receipts[0])
    const summary = render(createElement(SessionSummary, { session: current.sessions[0], modules: modules.getSnapshot().modules }))
    expect(summary).not.toContain('Teilweise verstanden')
    expect(summary).toContain('Alte Notiz')
    // The audit view still exposes the untouched historical assessment.
    expect(render(createElement(SessionHistoryDetails, { session: current.sessions[0], history: current.sessionHistory, modules: modules.getSnapshot().modules, onClose() {} }))).toContain('Teilweise verstanden')
    await store.reload()
    expect(store.getSnapshot().document).toEqual(current)
  })
})
