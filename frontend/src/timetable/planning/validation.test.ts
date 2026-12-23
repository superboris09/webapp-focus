import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { emptyPlanningSettings } from './types'
import { normalizeAbsence, normalizeCommitmentException, normalizeDayOverride, normalizeFixedCommitment,
  normalizeModuleLearningDemand, normalizePlanningSettings, normalizeTimeWindow, normalizeWeeklyProfile, PlanningValidationError } from './validation'
import { absenceId, commitment, exceptionId, moduleId, profile, settings, timestamp, window } from './testFixtures'
import { resetLanguageForTests } from '../../i18n/language'

beforeEach(() => resetLanguageForTests('de'))
afterEach(() => resetLanguageForTests('en'))

describe('Wochenprofil und harte/ weiche Lernzeitfenster', () => {
  it('erhält mehrere erlaubte Fenster, Präferenzen, Limits und Zeitzone ohne Mutation', () => {
    const input = profile()
    const before = structuredClone(input)
    const result = normalizeWeeklyProfile(input)
    expect(result).toEqual(before)
    expect(input).toEqual(before)
    expect(result.days[0]).not.toBe(input.days[0])
    result.days[0].allowedWindows[0].startTime = '08:00'
    expect(input).toEqual(before)
  })

  it('verlangt sieben eindeutige Tage und erlaubt vollständig lernfreie Wochen', () => {
    expect(() => normalizeWeeklyProfile({ ...profile(), days: profile().days.slice(1) })).toThrow(PlanningValidationError)
    const input = profile()
    input.days[6].weekday = 1
    expect(() => normalizeWeeklyProfile(input)).toThrow(/Doppelte/)
    const free = profile()
    free.days = free.days.map(day => ({ ...day, allowedWindows: [], preferredWindows: [], maxSelfStudyMinutes: 0 }))
    free.maxWeeklySelfStudyMinutes = 0
    expect(normalizeWeeklyProfile(free)).toEqual(free)
  })

  it.each(['Mars/Olympus', '', '+02:00'])('weist ungültige Zeitzone %s zurück', timeZone => {
    expect(() => normalizeWeeklyProfile({ ...profile(), timeZone })).toThrow(/Zeitzone/)
  })

  it.each([
    { minimumBlockMinutes: 0 }, { preferredBlockMinutes: 20 }, { minimumBreakMinutes: -1 },
    { maxModulesPerDay: 0 }, { maxModulesPerDay: 1.5 }, { maxWeeklySelfStudyMinutes: 10081 },
    { maxWeeklySelfStudyMinutes: NaN }, { preferredBlockMinutes: Infinity },
  ])('weist ungültige Profilgrenzen zurück: %j', patch => {
    expect(() => normalizeWeeklyProfile({ ...profile(), ...patch })).toThrow(PlanningValidationError)
  })

  it('weist überlappende Fenster und Präferenzen außerhalb der Verfügbarkeit zurück', () => {
    const input = profile()
    input.days[0].allowedWindows.push({ startTime: '11:00', endTime: '13:00' })
    expect(() => normalizeWeeklyProfile(input)).toThrow(/überschneiden/)
    input.days[0].allowedWindows = [{ ...window }]
    input.days[0].preferredWindows = [{ startTime: '11:00', endTime: '13:00' }]
    expect(() => normalizeWeeklyProfile(input)).toThrow(/innerhalb/)
    input.days[0].preferredWindows = [{ startTime: '10:00', endTime: '11:00' }, { startTime: '10:30', endTime: '11:30' }]
    expect(() => normalizeWeeklyProfile(input)).toThrow(/überschneiden/)
  })

  it('erlaubt Präferenzen über angrenzende Fenster, aber nicht über Lücken', () => {
    const day = { date: '2026-11-11', maxSelfStudyMinutes: 60,
      allowedWindows: [{ startTime: '09:00', endTime: '10:00' }, { startTime: '10:00', endTime: '11:00' }],
      preferredWindows: [{ startTime: '09:30', endTime: '10:30' }] }
    expect(normalizeDayOverride(day)).toEqual(day)
    day.allowedWindows[1].startTime = '10:15'
    expect(() => normalizeDayOverride(day)).toThrow(/innerhalb/)
  })

  it('weist Tageslimits ohne Verfügbarkeit und außerhalb der Grenzen zurück', () => {
    const input = profile()
    input.days[6].maxSelfStudyMinutes = 1
    expect(() => normalizeWeeklyProfile(input)).toThrow(/Tageslimit/)
    input.days[6].maxSelfStudyMinutes = 0
    input.days[0].maxSelfStudyMinutes = 1441
    expect(() => normalizeWeeklyProfile(input)).toThrow(PlanningValidationError)
  })
})

describe('Kalenderdaten und Uhrzeiten', () => {
  it.each(['24:00', '09:60', '9:00', '12:00:00', '', '2026-11-11T09:00Z'])('weist ungültige Uhrzeit %s zurück', startTime => {
    expect(() => normalizeTimeWindow({ startTime, endTime: '23:59' })).toThrow(PlanningValidationError)
  })
  it.each([
    { startTime: '10:00', endTime: '10:00' },
    { startTime: '23:00', endTime: '01:00' },
  ])('weist leere oder über Mitternacht laufende Intervalle zurück', input => {
    expect(() => normalizeTimeWindow(input)).toThrow(/selben Tag/)
  })
  it.each(['0000-01-01', '2027-02-29', '2026-13-01', '2026-2-01', '10000-01-01', '2026-11-11T00:00:00Z'])('weist ungültiges Datum %s zurück', date => {
    expect(() => normalizeDayOverride({ date, allowedWindows: [], preferredWindows: [], maxSelfStudyMinutes: 0 })).toThrow(PlanningValidationError)
  })
  it.each(['0001-01-01', '9999-12-31', '2028-02-29', '2027-03-28', '2027-10-31'])('speichert Kalendertag %s ohne Zeitzonenverschiebung', date => {
    expect(normalizeDayOverride({ date, allowedWindows: [], preferredWindows: [], maxSelfStudyMinutes: 0 }).date).toBe(date)
  })
})

describe('Verpflichtungen, Serien und Ausnahmen', () => {
  it.each(['lecture', 'lecture-exercise', 'group-exercise', 'work', 'hobby', 'other'])('unterstützt Kategorie %s als Einzeltermin', category => {
    const result = normalizeFixedCommitment({ ...commitment(), category, moduleId: null, schedule: { kind: 'once', date: '2026-11-11' } })
    expect(result.category).toBe(category)
    expect(result.schedule).toEqual({ kind: 'once', date: '2026-11-11' })
  })
  it('unterstützt wöchentliche Serien mit offenen und geschlossenen Gültigkeitsgrenzen', () => {
    expect(normalizeFixedCommitment(commitment())).toEqual(commitment())
    expect(normalizeFixedCommitment({ ...commitment(), schedule: { kind: 'weekly', weekdays: [7, 1] } }).schedule)
      .toEqual({ kind: 'weekly', weekdays: [1, 7], validFrom: null, validUntil: null })
    for (const weekdays of [[], [0], [8], [1, 1], [1.5]]) {
      expect(() => normalizeFixedCommitment({ ...commitment(), schedule: { kind: 'weekly', weekdays } })).toThrow(PlanningValidationError)
    }
    expect(() => normalizeFixedCommitment({ ...commitment(), schedule: { kind: 'monthly' } })).toThrow(PlanningValidationError)
    expect(() => normalizeFixedCommitment({ ...commitment(), schedule: { kind: 'weekly', weekdays: [3], validFrom: '2027-01-01', validUntil: '2026-12-31' } })).toThrow(/Gültigkeitsende/)
  })
  it('validiert Identität, Titel, Modulreferenz und Kategorie', () => {
    for (const patch of [{ id: 'bad' }, { title: '' }, { title: 'x'.repeat(121) }, { moduleId: 'bad' }, { category: 'exam' }]) {
      expect(() => normalizeFixedCommitment({ ...commitment(), ...patch })).toThrow(PlanningValidationError)
    }
    expect(normalizeFixedCommitment({ ...commitment(), title: ' Arbeit ' }).title).toBe('Arbeit')
  })
  it('unterstützt Absagen und Verschiebungen mit unverändertem Ursprungsdatum', () => {
    const input = settings()
    expect(normalizePlanningSettings(input).commitmentExceptions[0].kind).toBe('cancel')
    input.commitmentExceptions = [{ ...input.commitmentExceptions[0], kind: 'replace', date: '2026-11-16', ...window }]
    expect(normalizePlanningSettings(input).commitmentExceptions[0]).toMatchObject({ occurrenceDate: '2026-11-11', date: '2026-11-16' })
    expect(() => normalizeCommitmentException({ ...input.commitmentExceptions[0], kind: 'unknown' })).toThrow(PlanningValidationError)
  })
  it('verlangt eine tatsächliche Serieninstanz innerhalb der Gültigkeit', () => {
    for (const occurrenceDate of ['2026-11-12', '2026-09-30', '2027-03-03']) {
      const input = settings()
      input.commitmentExceptions[0].occurrenceDate = occurrenceDate
      expect(() => normalizePlanningSettings(input)).toThrow(/Serientermin/)
    }
    const input = settings()
    input.commitments = []
    expect(() => normalizePlanningSettings(input)).toThrow(/vorhandenen/)
    input.commitments = [{ ...commitment(), schedule: { kind: 'once', date: '2026-11-11' } }]
    expect(() => normalizePlanningSettings(input)).toThrow(/wöchentlichen/)
  })
  it('erlaubt Ausnahmen auf inklusiven Grenzen und verweigert doppelte Ausnahmen', () => {
    const input = settings()
    input.commitments[0].schedule = { kind: 'weekly', weekdays: [3], validFrom: '2026-11-11', validUntil: '2026-11-11' }
    expect(normalizePlanningSettings(input)).toEqual(input)
    input.commitmentExceptions.push({ ...input.commitmentExceptions[0], id: absenceId })
    expect(() => normalizePlanningSettings(input)).toThrow(/Doppelte/)
  })
})

describe('Abwesenheiten und Tagesausnahmen', () => {
  it('erhält ganze und teilweise Abwesenheiten, auch über Jahresgrenzen', () => {
    const absence = settings().absences[0]
    expect(normalizeAbsence(absence)).toEqual(absence)
    expect(normalizeAbsence({ ...absence, startDate: '2026-12-24', endDate: '2026-12-24', window })).toMatchObject({ window })
    expect(() => normalizeAbsence({ ...absence, endDate: '2026-12-23' })).toThrow(/Beginn/)
    expect(() => normalizeAbsence({ ...absence, window: { startTime: '12:00', endTime: '10:00' } })).toThrow(PlanningValidationError)
  })
  it('lässt eine Tagesausnahme eine Abwesenheit nicht löschen oder abschwächen', () => {
    const input = settings()
    const result = normalizePlanningSettings(input)
    expect(result.absences).toEqual(input.absences)
    expect(result.dayOverrides).toEqual(input.dayOverrides)
    expect(result.absences[0].window).toBeNull()
  })
  it('verweigert doppelte IDs, doppelte Tagesausnahmen und doppelte Modulbedarfe', () => {
    for (const field of ['commitments', 'absences', 'dayOverrides', 'moduleDemands'] as const) {
      const input = settings()
      const list = input[field] as unknown[]
      list.push(structuredClone(list[0]))
      expect(() => normalizePlanningSettings(input)).toThrow(/Doppelte/)
    }
    expect(() => normalizePlanningSettings({ ...settings(), commitmentExceptions: [
      { id: exceptionId, commitmentId: 'invalid', occurrenceDate: '2026-11-11', kind: 'cancel' },
    ] })).toThrow(PlanningValidationError)
  })
})

describe('Lernbedarf mit unbekannten Werten', () => {
  it('akzeptiert Wochenziele ohne Restaufwand und normalisiert fehlende Werte zu null', () => {
    expect(normalizeModuleLearningDemand({ moduleId, weeklyTargetMinutes: 180 })).toEqual(settings().moduleDemands[0])
    expect(normalizeModuleLearningDemand({ moduleId })).toEqual({ ...settings().moduleDemands[0], weeklyTargetMinutes: null })
    expect(normalizePlanningSettings(emptyPlanningSettings())).toEqual(emptyPlanningSettings())
  })
  it('unterscheidet unbekannt von null Minuten und rechnet Fortschritt nicht doppelt an', () => {
    const result = normalizeModuleLearningDemand({ moduleId, remainingMinutes: 300, weeklyTargetMinutes: 0, progressPercent: 75,
      estimateSource: 'user', estimateUpdatedAt: timestamp })
    expect(result.remainingMinutes).toBe(300)
    expect(result.weeklyTargetMinutes).toBe(0)
    expect(normalizeModuleLearningDemand({ ...result, remainingMinutes: 0 }).remainingMinutes).toBe(0)
    expect(normalizeModuleLearningDemand({ ...result, estimateSource: 'derived' }).estimateSource).toBe('derived')
  })
  it.each([
    { remainingMinutes: 5 }, { estimateSource: 'user' },
    { remainingMinutes: -1 }, { weeklyTargetMinutes: '3' }, { weeklyTargetMinutes: 10081 },
    { weeklyTargetMinutes: 0.5 }, { progressPercent: -1 }, { progressPercent: 101 }, { progressPercent: NaN },
    { remainingMinutes: Infinity }, { estimateSource: 'ai' }, { estimateUpdatedAt: '2026-11-11' },
  ])('weist ungültige Bedarfsangaben zurück: %j', patch => {
    expect(() => normalizeModuleLearningDemand({ moduleId, ...patch })).toThrow(PlanningValidationError)
  })
  it('akzeptiert Fortschrittsgrenzen und entfernt fremde Felder', () => {
    for (const progressPercent of [0, 12.5, 100]) {
      expect(normalizeModuleLearningDemand({ moduleId, progressPercent, completed: true })).toEqual({
        ...settings().moduleDemands[0], weeklyTargetMinutes: null, progressPercent,
      })
    }
  })
})
