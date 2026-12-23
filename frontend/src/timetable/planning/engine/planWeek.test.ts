import { afterEach, describe, expect, it, vi, beforeEach } from 'vitest'
import { planWeek } from './planWeek'
import { validatePlan } from './validatePlan'
import { block, fixture, id, module, timestamp } from './fixtures'
import { resetLanguageForTests } from '../../../i18n/language'

beforeEach(() => resetLanguageForTests('de'))
afterEach(() => resetLanguageForTests('en'))

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('Deterministische individuelle Wochenplanung', () => {
  it('plant nur den gewünschten Bedarf und verteilt ihn über mehrere Tage', () => {
    const input = fixture()
    const result = planWeek(input)
    expect(result.proposedMinutes).toBe(120)
    expect(result.blocks).toHaveLength(2)
    expect(new Set(result.blocks.map(block => block.date)).size).toBe(2)
    expect(result.unplannedMinutes).toBe(0)
    expect(result.bottlenecks).toEqual([])
    expect(result.rulesVersion).toBe('2A.2-v1')
    expect(result.blocks.every(block => !('id' in block) && !('createdAt' in block))).toBe(true)
    expect(validatePlan(input, result.blocks)).toEqual([])
  })
  it('nutzt bevorzugte Zeiten, bleibt aber bei Bedarf auch außerhalb dieser Präferenzen', () => {
    const input = fixture()
    for (const day of input.settings.profile.days) if (day.allowedWindows.length) day.preferredWindows = [{ startTime: '14:00', endTime: '16:00' }]
    const result = planWeek(input)
    expect(result.blocks.every(block => block.startTime >= '14:00' && block.endTime <= '16:00')).toBe(true)
    for (const day of input.settings.profile.days) if (day.allowedWindows.length) day.preferredWindows = [{ startTime: '14:00', endTime: '14:10' }]
    expect(planWeek(input).proposedMinutes).toBe(120)
  })
  it('bevorzugt dringende Module, ohne andere Module bei ausreichender Kapazität zu verdrängen', () => {
    const input = fixture()
    input.modules.push(module(2, { examDate: '2026-11-11', difficulty: 'hard', examAttempt: 3 }))
    input.settings.moduleDemands.push({ ...input.settings.moduleDemands[0], moduleId: id(2) })
    const result = planWeek(input)
    expect(result.modules.find(module => module.moduleId === id(2))!.priority.score).toBeGreaterThan(result.modules[0].priority.score)
    expect(result.modules.every(module => module.proposedMinutes === 120)).toBe(true)
    expect(result.blocks.filter(block => block.moduleId === id(2)).every(block => block.date < '2026-11-11')).toBe(true)
  })
  it('beschränkt Tage und Woche, statt freie Kalenderzeit vollständig zu füllen', () => {
    const input = fixture()
    input.settings.profile.maxWeeklySelfStudyMinutes = 90
    for (const day of input.settings.profile.days) day.maxSelfStudyMinutes = day.allowedWindows.length ? 45 : 0
    const result = planWeek(input)
    expect(result.proposedMinutes).toBe(90)
    for (const date of new Set(result.blocks.map(block => block.date))) {
      const minutes = result.blocks.filter(block => block.date === date).reduce((sum, block) => sum + Number(block.endTime.slice(0, 2)) * 60 + Number(block.endTime.slice(3)) - Number(block.startTime.slice(0, 2)) * 60 - Number(block.startTime.slice(3)), 0)
      expect(minutes).toBeLessThanOrEqual(45)
    }
    expect(result.unplannedMinutes).toBe(30)
    expect(result.bottlenecks.some(b => b.kind === 'capacity')).toBe(true)
  })
  it('achtet auf maximale Modulanzahl einschließlich bestehender verwaister Blöcke', () => {
    const input = fixture()
    input.settings.profile.maxModulesPerDay = 1
    for (const day of input.settings.profile.days.slice(1)) { day.allowedWindows = []; day.maxSelfStudyMinutes = 0 }
    input.existingBlocks = [block(1, { moduleId: id(999), endTime: '09:30' })]
    const result = planWeek(input)
    expect(result.blocks).toEqual([])
    expect(result.warnings.some(warning => warning.code === 'orphan-block')).toBe(true)
    expect(result.bottlenecks.some(b => b.kind === 'constraints')).toBe(true)
  })
  it('nutzt ausgefallene Serientermine, sperrt aber hereingeschobene Termine aus der Vorwoche', () => {
    const input = fixture()
    for (const day of input.settings.profile.days.slice(1)) { day.allowedWindows = []; day.maxSelfStudyMinutes = 0 }
    input.settings.profile.days[0].allowedWindows = [{ startTime: '09:00', endTime: '10:00' }]
    input.settings.moduleDemands[0].weeklyTargetMinutes = 60
    input.settings.commitments = [{ id: id(20), title: 'Übung', category: 'lecture-exercise', moduleId: null, startTime: '09:00', endTime: '10:00',
      schedule: { kind: 'weekly', weekdays: [1], validFrom: null, validUntil: null } }]
    expect(planWeek(input).blocks).toEqual([])
    input.settings.commitmentExceptions = [{ id: id(21), commitmentId: id(20), occurrenceDate: '2026-11-09', kind: 'cancel' }]
    expect(planWeek(input).proposedMinutes).toBe(60)
    input.settings.commitmentExceptions.push({ id: id(22), commitmentId: id(20), occurrenceDate: '2026-11-02', kind: 'replace', date: '2026-11-09', startTime: '09:00', endTime: '10:00' })
    const shifted = planWeek(input)
    expect(shifted.blocks).toEqual([])
    expect(shifted.commitments[0].occurrenceDate).toBe('2026-11-02')
  })
  it('erhält bestehende Termine und rechnet ihre Wochenzeit an', () => {
    const input = fixture()
    input.existingBlocks = [block()]
    const before = structuredClone(input.existingBlocks)
    const result = planWeek(input)
    expect(result.modules[0]).toMatchObject({ existingMinutes: 60, creditedMinutes: 60, proposedMinutes: 60 })
    expect(input.existingBlocks).toEqual(before)
    expect(validatePlan(input, result.blocks)).toEqual([])
    input.existingBlocks.push(...result.blocks.map((proposal, index) => block(index + 2, proposal)))
    expect(planWeek(input).blocks).toEqual([])
  })
  it('plant nichts in vergangenen Minuten und berücksichtigt die Profilzeitzone', () => {
    const input = fixture()
    input.planningInstant = '2026-11-11T14:29:00.001Z'
    const result = planWeek(input)
    expect(result.blocks.every(block => block.date > '2026-11-11' || (block.date === '2026-11-11' && block.startTime >= '15:30'))).toBe(true)
    input.planningInstant = '2026-11-16T07:00:00.000Z'
    expect(planWeek(input).blocks).toEqual([])
  })
  it('plant bei vergangenen und heutigen Prüfungen nichts und füllt unbekannten Bedarf nicht mit CP', () => {
    const input = fixture()
    input.modules[0].examDate = '2026-11-09'
    expect(planWeek(input).blocks).toEqual([])
    input.modules[0].examDate = '2026-11-08'
    expect(planWeek(input).blocks).toEqual([])
    input.modules[0].examDate = null
    input.settings.moduleDemands[0].weeklyTargetMinutes = null
    input.modules[0].creditPoints = 60
    const result = planWeek(input)
    expect(result.blocks).toEqual([])
    expect(result.warnings.some(warning => warning.code === 'missing-demand')).toBe(true)
  })
  it('hält Mindestpausen ein und vermeidet vermeidbare zu kleine Restblöcke', () => {
    const input = fixture()
    for (const day of input.settings.profile.days.slice(1)) { day.allowedWindows = []; day.maxSelfStudyMinutes = 0 }
    input.settings.moduleDemands[0].weeklyTargetMinutes = 70
    const result = planWeek(input)
    expect(result.proposedMinutes).toBe(70)
    expect(result.blocks).toHaveLength(2)
    expect(result.blocks[0]).toMatchObject({ startTime: '09:00', endTime: '09:45' })
    expect(result.blocks[1]).toMatchObject({ startTime: '09:55', endTime: '10:20' })
  })
  it('unterscheidet Kapazitätsbeweise von einer nicht vollständig gefundenen Verteilung', () => {
    const input = fixture()
    for (const day of input.settings.profile.days.slice(1)) { day.allowedWindows = []; day.maxSelfStudyMinutes = 0 }
    input.settings.profile.days[0].allowedWindows = [{ startTime: '09:00', endTime: '12:00' }]
    input.settings.profile.minimumBreakMinutes = 60
    input.settings.moduleDemands[0].weeklyTargetMinutes = 180
    const result = planWeek(input)
    expect(result.capacityUpperBoundMinutes).toBe(180)
    expect(result.proposedMinutes).toBe(120)
    expect(result.bottlenecks.some(b => b.kind === 'capacity')).toBe(false)
    expect(result.bottlenecks.some(b => b.kind === 'heuristic')).toBe(true)
    input.settings.absences = [{ id: id(50), title: 'Urlaub', startDate: '2026-11-09', endDate: '2026-11-15', window: null }]
    const empty = planWeek(input)
    expect(empty.proposedMinutes).toBe(0)
    expect(empty.bottlenecks.some(b => b.kind === 'capacity')).toBe(true)
  })
  it('erkennt modulbezogenen Prüfungsschluss und Bedarf unter der Mindestblockdauer', () => {
    const input = fixture()
    input.modules[0].examDate = '2026-11-10'
    input.settings.profile.days[0].maxSelfStudyMinutes = 60
    const result = planWeek(input)
    expect(result.unplannedMinutes).toBe(60)
    expect(result.bottlenecks.some(b => b.kind === 'constraints')).toBe(true)
    input.settings.moduleDemands[0].weeklyTargetMinutes = 15
    expect(planWeek(input).bottlenecks.some(b => b.kind === 'constraints')).toBe(true)
  })
  it('liefert stabile IDs und fachlich identische Ergebnisse unabhängig von Listenreihenfolge und Host-Zeitzone', () => {
    const input = fixture()
    input.modules.push(module(2))
    input.settings.moduleDemands.push({ ...input.settings.moduleDemands[0], moduleId: id(2) })
    const first = planWeek(input)
    vi.stubEnv('TZ', 'America/Los_Angeles')
    input.modules.reverse(); input.settings.moduleDemands.reverse(); input.settings.profile.days.reverse()
    expect(planWeek(input)).toEqual(first)
    expect(new Set(first.blocks.map(block => block.proposalId)).size).toBe(first.blocks.length)
  })
  it('akzeptiert tief eingefrorene Eingaben und liest weder implizite Uhrzeit noch localStorage', () => {
    const input = fixture()
    const before = structuredClone(input)
    function freeze(value: unknown) {
      if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value) }
    }
    freeze(input)
    const storage = { getItem: vi.fn(() => { throw new Error('Kein Speicherzugriff erlaubt') }), setItem: vi.fn(() => { throw new Error('Kein Speicherzugriff erlaubt') }) }
    vi.stubGlobal('localStorage', storage)
    const NativeDate = Date
    vi.stubGlobal('Date', class extends NativeDate {
      constructor(value?: string | number) { if (value === undefined) throw new Error('Keine implizite Uhrzeit'); super(value) }
      static now() { throw new Error('Kein Date.now') }
    })
    expect(planWeek(input).proposedMinutes).toBe(120)
    expect(input).toEqual(before)
    expect(storage.getItem).not.toHaveBeenCalled(); expect(storage.setItem).not.toHaveBeenCalled()
  })
  it.each([
    ['2026-12-28', '2026-12-28T07:00:00.000Z'],
    ['2028-02-28', '2028-02-28T07:00:00.000Z'],
  ])('plant korrekt über die Kalendergrenze %s', (weekOf, planningInstant) => {
    const input = fixture()
    input.weekOf = weekOf; input.planningInstant = planningInstant; input.modules[0].examDate = null
    const result = planWeek(input)
    expect(result.weekStart).toBe(weekOf)
    expect(result.proposedMinutes).toBe(120)
    expect(validatePlan(input, result.blocks)).toEqual([])
  })
  it.each(['2027-03-28', '2027-10-31'])('plant am Zeitumstellungstag %s ausschließlich eindeutige lokale Minuten', date => {
    const input = fixture()
    input.weekOf = date; input.planningInstant = `${date}T00:00:00.000Z`; input.modules[0].examDate = null
    input.settings.profile.days = input.settings.profile.days.map(day => ({ ...day, allowedWindows: [], maxSelfStudyMinutes: 0 }))
    input.settings.dayOverrides = [{ date, allowedWindows: [{ startTime: '00:00', endTime: '05:00' }], preferredWindows: [], maxSelfStudyMinutes: 300 }]
    const result = planWeek(input)
    expect(result.blocks.length).toBeGreaterThan(0)
    expect(result.blocks.every(block => block.endTime <= '02:00' || block.startTime >= '03:00')).toBe(true)
    expect(result.warnings.some(warning => warning.code === 'timezone-transition')).toBe(true)
    expect(validatePlan(input, result.blocks)).toEqual([])
  })
  it.each([0, 1, 2, 3, 4, 5, 6, 7])('hält harte Grenzen im festen Szenario %s ein', scenario => {
      const input = fixture()
      input.modules.push(module(2, { examDate: '2026-11-12', difficulty: 'hard' }))
      input.settings.moduleDemands[0].weeklyTargetMinutes = 30 + scenario * 60
      input.settings.moduleDemands.push({ ...input.settings.moduleDemands[0], moduleId: id(2), weeklyTargetMinutes: 150 })
      input.settings.profile.maxWeeklySelfStudyMinutes = 120 + scenario * 35
      input.settings.profile.maxModulesPerDay = scenario % 2 + 1
      input.settings.profile.minimumBreakMinutes = scenario * 5
      input.settings.commitments = [{ id: id(30), title: 'Arbeit', category: 'work', moduleId: null, startTime: '10:00', endTime: '14:00',
        schedule: { kind: 'weekly', weekdays: [1, 3, 5], validFrom: null, validUntil: null } }]
      input.settings.absences = [{ id: id(31), title: 'Abwesenheit', startDate: '2026-11-10', endDate: '2026-11-10', window: { startTime: '09:00', endTime: '12:00' } }]
      input.existingBlocks = [block(1, { endTime: '09:30' })]
      const before = structuredClone(input)
      const result = planWeek(input)
      expect(validatePlan(input, result.blocks)).toEqual([])
      expect(result.proposedMinutes).toBeLessThanOrEqual(result.additionalNeededMinutes)
      expect(result.proposedMinutes + result.unplannedMinutes).toBe(result.additionalNeededMinutes)
      // Separate simple oracle: don't rely only on the engine's shared availability helpers.
      for (const proposal of result.blocks) {
        const weekday = (new Date(`${proposal.date}T00:00:00Z`).getUTCDay() + 6) % 7 + 1
        const allowed = input.settings.profile.days.find(day => day.weekday === weekday)!.allowedWindows
        expect(allowed.some(window => proposal.startTime >= window.startTime && proposal.endTime <= window.endTime)).toBe(true)
        expect(result.commitments.some(commitment => commitment.date === proposal.date && proposal.startTime < commitment.endTime && commitment.startTime < proposal.endTime)).toBe(false)
        expect(input.existingBlocks.some(existing => existing.date === proposal.date && proposal.startTime < existing.endTime && existing.startTime < proposal.endTime)).toBe(false)
        expect(input.settings.absences.some(absence => absence.startDate <= proposal.date && absence.endDate >= proposal.date
          && (!absence.window || proposal.startTime < absence.window.endTime && absence.window.startTime < proposal.endTime))).toBe(false)
      }
      expect(input).toEqual(before)
  })
  it('schützt alte Daten selbst bei überlastetem Wochenbudget oder widersprüchlichen Terminen', () => {
    const input = fixture()
    input.settings.profile.maxWeeklySelfStudyMinutes = 30
    input.existingBlocks = [block(1, { moduleId: id(999) }), block(2, { moduleId: id(998), startTime: '09:30', endTime: '10:30' })]
    const result = planWeek(input)
    expect(result.blocks).toEqual([])
    expect(result.warnings.some(warning => warning.code === 'existing-week-overload')).toBe(true)
    expect(result.warnings.some(warning => warning.code === 'existing-block-conflict')).toBe(true)
    expect(input.existingBlocks).toHaveLength(2)
  })
  it('reduziert Restaufwand weder durch Priorität noch durch die Erstellung eines Vorschlags', () => {
    const input = fixture()
    Object.assign(input.settings.moduleDemands[0], { remainingMinutes: 600, estimateSource: 'user', estimateUpdatedAt: timestamp, progressPercent: 80 })
    const result = planWeek(input)
    expect(result.proposedMinutes).toBe(120)
    expect(input.settings.moduleDemands[0].remainingMinutes).toBe(600)
  })
})
