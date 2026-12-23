import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { applySessionCommand } from './commands'
import { id, now, session } from './fixtures'
import type { SessionState } from './types'
import { resetLanguageForTests } from '../../i18n/language'

beforeEach(() => resetLanguageForTests('de'))
afterEach(() => resetLanguageForTests('en'))

const context = { planningInstant: now }
describe('Reine revisionsgesicherte Session-Aktionen', () => {
  it('verarbeitet eine wiederholte Aktion nur einmal, ohne Eingaben zu verändern', () => {
    const state: SessionState = { sessions: [], receipts: [] }, value = session()
    const command = { commandId: value.commandId, expectedRevision: 0, session: value }, before = structuredClone(command)
    const first = applySessionCommand(state, command, context)
    const repeated = applySessionCommand(first.state, command, context)
    expect(repeated.alreadyApplied).toBe(true)
    expect(repeated.state.sessions).toHaveLength(1)
    expect(repeated.state.sessions[0].allocations[0].minutes).toBe(40)
    expect(state.sessions).toEqual([]); expect(command).toEqual(before)
  })
  it('ersetzt eine Korrektur wirksam und rollt bei Wiederholung einer alten Aktion nicht zurück', () => {
    const value = session(), command = { commandId: value.commandId, expectedRevision: 0, session: value }
    const initial = applySessionCommand({ sessions: [], receipts: [] }, command, context)
    const corrected = structuredClone(value)
    corrected.revision = 2; corrected.commandId = id(900); corrected.allocations[0].minutes = 25
    const next = applySessionCommand(initial.state, { commandId: corrected.commandId, expectedRevision: 1, session: corrected }, context)
    expect(next.state.sessions).toHaveLength(1)
    expect(next.state.sessions[0].allocations[0].minutes).toBe(25)
    expect(applySessionCommand(next.state, command, context).state.sessions[0].revision).toBe(2)
    expect(initial.state.sessions[0].allocations[0].minutes).toBe(40)
  })
  it('verweigert geänderte Inhalte unter gleicher Aktions-ID, Revisionssprünge und Änderungen der ursprünglichen Aufgabe', () => {
    const value = session(), command = { commandId: value.commandId, expectedRevision: 0, session: value }
    const initial = applySessionCommand({ sessions: [], receipts: [] }, command, context).state
    const changed = structuredClone(command); changed.session.allocations[0].minutes = 20
    expect(() => applySessionCommand(initial, changed, context)).toThrow()
    const invalidRepeat = structuredClone(command)
    invalidRepeat.session.allocations[0].feedback = { understanding: null, moduleProgressPercent: NaN, note: '' }
    expect(() => applySessionCommand(initial, invalidRepeat, context)).toThrow()
    const correction = structuredClone(value); correction.commandId = id(900); correction.revision = 3
    expect(() => applySessionCommand(initial, { commandId: id(900), expectedRevision: 1, session: correction }, context)).toThrow()
    correction.revision = 2
    if (correction.kind === 'planned') correction.planned.goal = 'Andere ursprüngliche Aufgabe'
    expect(() => applySessionCommand(initial, { commandId: id(900), expectedRevision: 1, session: correction }, context)).toThrow(/ursprünglichen/)
  })
  it('verhindert eine zweite wirksame Rückmeldung zu demselben Block', () => {
    const value = session(), first = applySessionCommand({ sessions: [], receipts: [] }, { commandId: value.commandId, expectedRevision: 0, session: value }, context).state
    const duplicate = session(); duplicate.id = id(800); duplicate.commandId = id(801)
    expect(() => applySessionCommand(first, { commandId: duplicate.commandId, expectedRevision: 0, session: duplicate }, context)).toThrow(/Doppelte/)
  })
  it('erhält verwaiste historische Referenzen, verweigert aber neue unbekannte Modulzuordnungen', () => {
    const value = session(), initial = applySessionCommand({ sessions: [], receipts: [] }, { commandId: value.commandId, expectedRevision: 0, session: value }, context).state
    const corrected = structuredClone(value); corrected.revision = 2; corrected.commandId = id(900)
    expect(applySessionCommand(initial, { commandId: id(900), expectedRevision: 1, session: corrected }, { ...context, moduleIds: [] }).state.sessions).toHaveLength(1)
    corrected.allocations[0].moduleId = id(999)
    expect(() => applySessionCommand(initial, { commandId: id(900), expectedRevision: 1, session: corrected }, { ...context, moduleIds: [] })).toThrow(/Modul/)
  })
})
