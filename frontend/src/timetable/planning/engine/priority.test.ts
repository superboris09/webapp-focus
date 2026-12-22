import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { calculateDemand } from './demand'
import { calculatePriority, estimateCapacityBeforeExam } from './priority'
import { DEFAULT_PLANNING_RULES, resolveRules } from './rules'
import { prepareInput } from './input'
import { block, fixture, id, timestamp } from './fixtures'
import { resetLanguageForTests } from '../../../i18n/language'

beforeEach(() => resetLanguageForTests('de'))
afterEach(() => resetLanguageForTests('en'))

function priority(input = fixture()) { const prepared = prepareInput(input); return calculatePriority(prepared, calculateDemand(prepared).modules[0]) }

describe('Versionierte und erklärte Prioritätsregeln', () => {
  it('verwendet die vereinbarten Gewichte 40/30/15/10/5 und erklärt jeden Beitrag', () => {
    expect(DEFAULT_PLANNING_RULES.weights).toEqual({ exam: 40, pressure: 30, difficulty: 15, attempt: 10, credits: 5 })
    const result = priority()
    expect(result.components).toHaveLength(5)
    expect(result.components.every(part => part.explanation.length > 10)).toBe(true)
    expect(result.score).toBeGreaterThan(0)
    expect(result.score).toBeLessThanOrEqual(100)
  })
  it('priorisiert nähere Prüfungen, größere Schwierigkeit und höhere Versuche mit begrenztem Beitrag', () => {
    const far = fixture(), near = fixture()
    far.modules[0].examDate = '2027-04-01'
    near.modules[0].examDate = '2026-11-11'
    expect(priority(near).score).toBeGreaterThan(priority(far).score)
    const easy = fixture(), hard = fixture()
    easy.modules[0].difficulty = 'easy'
    hard.modules[0].difficulty = 'hard'
    hard.modules[0].examAttempt = 100000
    expect(priority(hard).score).toBeGreaterThan(priority(easy).score)
    expect(priority(hard).components.find(part => part.factor === 'attempt')?.points).toBe(10)
  })
  it('bezieht bekannte Verpflichtungen, Abwesenheiten und bestehende Blöcke in die Kapazitätsschätzung ein', () => {
    const input = fixture()
    input.existingBlocks = [block()]
    input.settings.absences = [{ id: id(20), title: 'Urlaub', startDate: '2026-11-10', endDate: '2026-11-10', window: null }]
    input.settings.commitments = [{ id: id(21), title: 'Arbeit', category: 'work', moduleId: null,
      startTime: '10:00', endTime: '17:00', schedule: { kind: 'once', date: '2026-11-09' } }]
    expect(estimateCapacityBeforeExam(prepareInput(input), '2026-11-11').minutes).toBe(0)
    input.settings.commitments = []
    expect(estimateCapacityBeforeExam(prepareInput(input), '2026-11-11').minutes).toBe(180)
  })
  it('steigert den Aufwandsdruck bei höherem Restaufwand, ohne Fortschritt erneut abzuziehen', () => {
    const input = fixture()
    Object.assign(input.settings.moduleDemands[0], { remainingMinutes: 60, estimateSource: 'user', estimateUpdatedAt: timestamp, progressPercent: 99 })
    const low = priority(input)
    input.settings.moduleDemands[0].remainingMinutes = 100000
    expect(priority(input).score).toBeGreaterThan(low.score)
    expect(priority(input).components.find(part => part.factor === 'pressure')?.points).toBe(30)
    expect(low.components.find(part => part.factor === 'pressure')?.points).toBeGreaterThan(0)
  })
  it('begrenzt CP auf einen kleinen ergänzenden Beitrag und kennzeichnet lange Prognosen', () => {
    const input = fixture()
    input.modules[0].creditPoints = 60
    input.modules[0].examDate = '2030-01-01'
    Object.assign(input.settings.moduleDemands[0], { remainingMinutes: 60, estimateSource: 'user', estimateUpdatedAt: timestamp })
    const result = priority(input)
    expect(result.components.find(part => part.factor === 'credits')?.points).toBe(5)
    expect(result.components.find(part => part.factor === 'pressure')?.explanation).toContain('hochgerechnet')
  })
  it('verlangt für geänderte Regeln eine eigene Version und weist ungültige Gewichte zurück', () => {
    expect(() => resolveRules({ ...DEFAULT_PLANNING_RULES, weights: { ...DEFAULT_PLANNING_RULES.weights, exam: 20 } })).toThrow(/Versionskennung/)
    expect(resolveRules({ ...DEFAULT_PLANNING_RULES, version: 'custom-v1', weights: { ...DEFAULT_PLANNING_RULES.weights, exam: 20 } }).weights.exam).toBe(20)
    for (const value of [-1, NaN, Infinity]) expect(() => resolveRules({ ...DEFAULT_PLANNING_RULES, version: 'test', weights: { ...DEFAULT_PLANNING_RULES.weights, exam: value } })).toThrow()
    expect(() => resolveRules({ ...DEFAULT_PLANNING_RULES, nearExamDays: 0 })).toThrow()
    expect(resolveRules({ creditReference: 10, attemptReference: 3, nearExamDays: 28, weights: { credits: 5, attempt: 10, difficulty: 15, pressure: 30, exam: 40 }, version: '2A.2-v1' })).toEqual(DEFAULT_PLANNING_RULES)
  })
})
