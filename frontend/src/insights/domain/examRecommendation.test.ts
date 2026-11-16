import { afterEach, describe, expect, it, vi } from 'vitest'
import { EXPLANATION, INSIGHTS_CONFIG } from './config'
import { addDays, daysBetween } from './dates'
import {
  projectHours,
  toExamInput,
  verdictFor,
  writeExamThisTerm,
} from './examRecommendation'
import type { DailyQuizRollup, DailyStudyRollup, ExamInput, InsightsSnapshot, Priority } from './types'

const TODAY = '2026-11-16'
const BANNED = /\b(behind|failed|missed|only|streak lost)\b/i

function input(fields: {
  ects: number
  priority: Priority
  hoursStudied: number
  hoursLastWindow: number
  daysLeft: number
  coverage: number
  quizAccuracy: number | null
}): ExamInput {
  return {
    moduleId: 'mod',
    ects: fields.ects,
    priority: fields.priority,
    examDate: addDays(TODAY, fields.daysLeft),
    termStart: '2026-08-24',
    today: TODAY,
    hoursStudied: fields.hoursStudied,
    hoursLastWindow: fields.hoursLastWindow,
    coverage: fields.coverage,
    quizAccuracy: fields.quizAccuracy,
  }
}

function codes(result: ReturnType<typeof writeExamThisTerm>) {
  return result.reasons.map((reason) => reason.code)
}

const likely = input({
  ects: 5,
  priority: 'high',
  hoursStudied: 90,
  hoursLastWindow: 28,
  daysLeft: 25,
  coverage: 0.72,
  quizAccuracy: 0.8,
})

afterEach(() => {
  vi.useRealTimers()
})

describe('dates', () => {
  it('counts calendar days without the clock', () => {
    expect(daysBetween('2026-11-16', '2026-11-16')).toBe(0)
    expect(daysBetween('2026-11-16', '2026-12-10')).toBe(24)
    expect(daysBetween('2026-11-16', '2026-12-21')).toBe(35)
    expect(daysBetween('2026-11-16', '2026-12-26')).toBe(40)
    expect(addDays('2026-11-16', 24)).toBe('2026-12-10')
    expect(addDays('2026-08-24', 84)).toBe('2026-11-16')
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29')
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01')
    expect(addDays(TODAY, -13)).toBe('2026-11-03')
    expect(() => daysBetween('2026-02-31', TODAY)).toThrow(RangeError)
  })
})

describe('writeExamThisTerm', () => {
  it('1. scores a likely exam at 89 with 1.9 h/day', () => {
    const result = writeExamThisTerm(likely)
    expect(result.requiredHours).toBe(137.5)
    expect(result.projectedHours).toBe(140)
    expect(result.paceRatio).toBeCloseTo(140 / 137.5, 5)
    expect(result.hoursPerDayNeeded).toBeCloseTo(1.9, 5)
    expect(result.hoursPerWeekNeeded).toBeCloseTo(13.3, 5)
    expect(result.hoursPerWeekNeeded).toBeCloseTo(result.hoursPerDayNeeded * 7, 8)
    expect(result.score).toBe(89)
    expect(result.verdict).toBe('likely')
    expect(result.daysLeft).toBe(25)
    expect(codes(result)).toContain('ON_TRACK')
    expect(codes(result)).toContain('HIGH_PRIORITY')
    expect(result.reasons.every((reason) => !BANNED.test(reason.message))).toBe(true)
  })

  it('2. scores a possible exam at 58', () => {
    const result = writeExamThisTerm(
      input({
        ects: 5,
        priority: 'med',
        hoursStudied: 40,
        hoursLastWindow: 21,
        daysLeft: 30,
        coverage: 0.5,
        quizAccuracy: 0.6,
      }),
    )
    expect(result.requiredHours).toBe(137.5)
    expect(result.projectedHours).toBe(85)
    expect(result.paceRatio).toBeCloseTo(85 / 137.5, 5)
    expect(result.hoursPerDayNeeded).toBeCloseTo(3.25, 5)
    expect(result.score).toBe(58)
    expect(result.verdict).toBe('possible')
    expect(codes(result)).toContain('BEHIND_PACE')
    expect(codes(result)).not.toContain('ON_TRACK')
  })

  it('3. keeps a high score at Possible when the pace check fails', () => {
    const result = writeExamThisTerm(
      input({
        ects: 4,
        priority: 'high',
        hoursStudied: 60,
        hoursLastWindow: 21,
        daysLeft: 25,
        coverage: 1,
        quizAccuracy: 1,
      }),
    )
    expect(result.requiredHours).toBe(110)
    expect(result.projectedHours).toBe(97.5)
    expect(result.paceRatio).toBeCloseTo(97.5 / 110, 5)
    expect(result.score).toBe(95)
    expect(result.verdict).toBe('possible')
    expect(codes(result)[0]).toBe('PACE_BELOW_TARGET')
  })

  it('4. postpones an infeasible plan and caps the score at 24', () => {
    const result = writeExamThisTerm(
      input({
        ects: 10,
        priority: 'high',
        hoursStudied: 20,
        hoursLastWindow: 7,
        daysLeft: 7,
        coverage: 0.2,
        quizAccuracy: null,
      }),
    )
    expect(result.requiredHours).toBe(275)
    expect(result.hoursPerDayNeeded).toBeCloseTo(36.4, 1)
    expect(result.score).toBe(24)
    expect(result.score).toBeLessThanOrEqual(44)
    expect(result.verdict).toBe('postpone')
    expect(codes(result)[0]).toBe('INFEASIBLE_DAILY_LOAD')
    expect(codes(result)).toContain('NO_QUIZ_DATA')
    // HEAVY_MODULE is produced after these four and cut by MAX_REASONS. See the order test.
    expect(codes(result)).toEqual(['INFEASIBLE_DAILY_LOAD', 'BEHIND_PACE', 'LOW_COVERAGE', 'NO_QUIZ_DATA'])
  })

  it('5. reweights case 1 when quiz data is absent and scores 91', () => {
    const result = writeExamThisTerm({ ...likely, quizAccuracy: null })
    expect(result.score).toBe(91)
    expect(result.verdict).toBe('likely')
    expect(codes(result)).toContain('NO_QUIZ_DATA')
  })

  it('6. stops on a passed exam', () => {
    const result = writeExamThisTerm(
      input({
        ects: 5,
        priority: 'high',
        hoursStudied: 90,
        hoursLastWindow: 28,
        daysLeft: -1,
        coverage: 0.72,
        quizAccuracy: 0.8,
      }),
    )
    expect(result.score).toBe(0)
    expect(result.verdict).toBe('postpone')
    expect(codes(result)).toEqual(['EXAM_PASSED'])
    expect(result.daysLeft).toBe(-1)
  })

  it('7. treats exam day as infeasible when hours remain, and scores it when they do not', () => {
    const open = writeExamThisTerm(
      input({
        ects: 5,
        priority: 'high',
        hoursStudied: 10,
        hoursLastWindow: 0,
        daysLeft: 0,
        coverage: 0.2,
        quizAccuracy: null,
      }),
    )
    expect(open.hoursPerDayNeeded).toBe(Number.POSITIVE_INFINITY)
    expect(open.hoursPerWeekNeeded).toBe(Number.POSITIVE_INFINITY)
    expect(open.verdict).toBe('postpone')
    expect(codes(open)[0]).toBe('INFEASIBLE_DAILY_LOAD')

    const covered = writeExamThisTerm(
      input({
        ects: 5,
        priority: 'high',
        hoursStudied: 140,
        hoursLastWindow: 28,
        daysLeft: 0,
        coverage: 0.8,
        quizAccuracy: 0.8,
      }),
    )
    expect(covered.hoursPerDayNeeded).toBe(0)
    expect(covered.hoursPerWeekNeeded).toBe(0)
    expect(codes(covered)).not.toContain('INFEASIBLE_DAILY_LOAD')
    expect(covered.score).toBeGreaterThan(0)
    expect(covered.verdict).not.toBe('postpone')
  })

  it('8. applies verdict thresholds to the rounded score', () => {
    expect(verdictFor(70, 0.95, true)).toBe('likely')
    expect(verdictFor(69, 0.95, true)).toBe('possible')
    expect(verdictFor(45, 0.5, true)).toBe('possible')
    expect(verdictFor(44, 0.5, true)).toBe('postpone')
    expect(verdictFor(90, 1.2, false)).toBe('postpone')
  })

  it('9. clamps coverage, accuracy, and the pace component', () => {
    const shared = {
      ects: 5,
      priority: 'high' as const,
      hoursStudied: 137.5,
      hoursLastWindow: 0,
      daysLeft: 25,
      coverage: 1,
      quizAccuracy: 0,
    }
    const paceOne = writeExamThisTerm(input(shared))
    const paceThree = writeExamThisTerm(input({ ...shared, hoursStudied: 412.5 }))
    expect(paceThree.paceRatio).toBeCloseTo(3, 5)
    expect(paceOne.score).toBe(80)
    expect(paceThree.score).toBe(80)

    const highCoverage = writeExamThisTerm(input({ ...shared, coverage: 1.4 }))
    const unitCoverage = writeExamThisTerm(input({ ...shared, coverage: 1 }))
    expect(highCoverage.score).toBe(unitCoverage.score)

    const negativeAccuracy = writeExamThisTerm(input({ ...shared, quizAccuracy: -0.2 }))
    const zeroAccuracy = writeExamThisTerm(input({ ...shared, quizAccuracy: 0 }))
    expect(negativeAccuracy.score).toBe(zeroAccuracy.score)

    for (const sample of [paceOne, paceThree, highCoverage, negativeAccuracy]) {
      expect(Number.isInteger(sample.score)).toBe(true)
      expect(sample.score).toBeGreaterThanOrEqual(0)
      expect(sample.score).toBeLessThanOrEqual(100)
    }
  })

  it('10. rejects a fixture that cannot be scored', () => {
    expect(() => writeExamThisTerm(input({ ...likely, ects: 0, daysLeft: 25 }))).toThrow(RangeError)
    expect(() => writeExamThisTerm({ ...likely, examDate: '2026-02-31' })).toThrow(RangeError)
    expect(() => writeExamThisTerm({ ...likely, hoursStudied: -2 })).toThrow(RangeError)
  })

  it('11. never lowers the score when hours, coverage, or accuracy rise', () => {
    const base = {
      ects: 5,
      priority: 'med' as const,
      hoursLastWindow: 14,
      daysLeft: 30,
      coverage: 0.4,
      quizAccuracy: 0.4,
    }
    let previous = -1
    for (const hoursStudied of [10, 30, 50, 80, 120, 160]) {
      const score = writeExamThisTerm(input({ ...base, hoursStudied })).score
      expect(score).toBeGreaterThanOrEqual(previous)
      previous = score
    }
    previous = -1
    for (const coverage of [0, 0.25, 0.5, 0.75, 1]) {
      const score = writeExamThisTerm(input({ ...base, hoursStudied: 40, coverage })).score
      expect(score).toBeGreaterThanOrEqual(previous)
      previous = score
    }
    previous = -1
    for (const quizAccuracy of [0, 0.25, 0.5, 0.75, 1]) {
      const score = writeExamThisTerm(input({ ...base, hoursStudied: 40, quizAccuracy })).score
      expect(score).toBeGreaterThanOrEqual(previous)
      previous = score
    }
  })

  it('12. returns the same recommendation when the clock changes', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2035-04-01T12:00:00Z'))
    const first = writeExamThisTerm(likely)
    vi.setSystemTime(new Date('1999-01-01T00:00:00Z'))
    const second = writeExamThisTerm(likely)
    expect(second).toEqual(first)
  })

  it('13. honours an hours-per-credit or share override', () => {
    const sample = input({
      ects: 5,
      priority: 'high',
      hoursStudied: 0,
      hoursLastWindow: 0,
      daysLeft: 25,
      coverage: 0,
      quizAccuracy: null,
    })
    expect(writeExamThisTerm(sample, { ...INSIGHTS_CONFIG, HOURS_PER_ECTS: 30 }).requiredHours).toBe(150)
    expect(writeExamThisTerm(sample, { ...INSIGHTS_CONFIG, SELF_STUDY_SHARE: 0.5 }).requiredHours).toBe(68.75)
  })

  it('14. keeps reason order and cuts at MAX_REASONS', () => {
    const heavy = input({
      ects: 10,
      priority: 'low',
      hoursStudied: 20,
      hoursLastWindow: 7,
      daysLeft: 7,
      coverage: 0.2,
      quizAccuracy: 0.5,
    })
    const capped = writeExamThisTerm(heavy)
    expect(capped.reasons.length).toBeLessThanOrEqual(INSIGHTS_CONFIG.MAX_REASONS)
    expect(codes(capped)).toEqual(['INFEASIBLE_DAILY_LOAD', 'BEHIND_PACE', 'LOW_COVERAGE', 'LOW_ACCURACY'])

    const full = writeExamThisTerm(heavy, { ...INSIGHTS_CONFIG, MAX_REASONS: 8 })
    expect(codes(full)).toEqual([
      'INFEASIBLE_DAILY_LOAD',
      'BEHIND_PACE',
      'LOW_COVERAGE',
      'LOW_ACCURACY',
      'HEAVY_MODULE',
      'LOW_PRIORITY',
    ])

    const paceGate = input({
      ects: 4,
      priority: 'high',
      hoursStudied: 60,
      hoursLastWindow: 21,
      daysLeft: 25,
      coverage: 1,
      quizAccuracy: 1,
    })
    expect(
      codes(writeExamThisTerm(paceGate, { ...INSIGHTS_CONFIG, MAX_REASONS: 8 })),
    ).toEqual(['PACE_BELOW_TARGET', 'BEHIND_PACE', 'STRONG_COVERAGE', 'STRONG_ACCURACY', 'HIGH_PRIORITY'])
  })

  it('keeps the explanation free of failure wording', () => {
    expect(BANNED.test(EXPLANATION)).toBe(false)
    expect(EXPLANATION).toContain('Postponing is a valid plan.')
  })
})

describe('projectHours', () => {
  it('15. lines up the projection with the recommendation and brackets it', () => {
    const termStart = '2026-10-19'
    const exam = input({
      ects: 5,
      priority: 'high',
      hoursStudied: 29,
      hoursLastWindow: 14,
      daysLeft: 25,
      coverage: 0.5,
      quizAccuracy: 0.8,
    })
    const studied: DailyStudyRollup[] = []
    for (let day = 0; day <= daysBetween(termStart, TODAY); day += 1) {
      studied.push({
        date: addDays(termStart, day),
        moduleId: 'mod',
        focusMinutes: 60,
        sessionsCompleted: 2,
        sessionsLeftEarly: 0,
      })
    }
    const aligned = { ...exam, termStart, moduleId: 'mod' }
    const recommendation = writeExamThisTerm(aligned)
    const projection = projectHours(aligned, studied)

    expect(projection.projected).toHaveLength(recommendation.daysLeft + 1)
    expect(projection.projected[0]).toEqual({ date: TODAY, hours: aligned.hoursStudied })
    expect(projection.projected[projection.projected.length - 1].hours).toBe(recommendation.projectedHours)
    expect(projection.projected[projection.projected.length - 1].date).toBe(aligned.examDate)
    projection.projected.forEach((point, index) => {
      expect(projection.bandLow[index].hours).toBeLessThanOrEqual(point.hours)
      expect(projection.bandHigh[index].hours).toBeGreaterThanOrEqual(point.hours)
    })
    expect(projection.required[0]).toEqual({ date: termStart, hours: 0 })
    expect(projection.required[projection.required.length - 1]).toEqual({
      date: aligned.examDate,
      hours: recommendation.requiredHours,
    })
    expect(projection.examDate).toBe(aligned.examDate)
    expect(projection.actual[projection.actual.length - 1].hours).toBe(29)
  })
})

describe('toExamInput', () => {
  it('16. sums this module inside the term and the 14-day window', () => {
    const dailyStudy: DailyStudyRollup[] = [
      { date: '2026-11-16', moduleId: 'bio', focusMinutes: 60, sessionsCompleted: 1, sessionsLeftEarly: 0 },
      { date: '2026-11-03', moduleId: 'bio', focusMinutes: 120, sessionsCompleted: 1, sessionsLeftEarly: 0 },
      { date: '2026-11-02', moduleId: 'bio', focusMinutes: 180, sessionsCompleted: 1, sessionsLeftEarly: 0 },
      { date: '2026-08-23', moduleId: 'bio', focusMinutes: 600, sessionsCompleted: 1, sessionsLeftEarly: 0 },
      { date: '2026-11-16', moduleId: 'other', focusMinutes: 300, sessionsCompleted: 1, sessionsLeftEarly: 0 },
      { date: '2026-11-16', moduleId: null, focusMinutes: 240, sessionsCompleted: 1, sessionsLeftEarly: 0 },
    ]
    const dailyQuiz: DailyQuizRollup[] = [
      { date: '2026-11-10', moduleId: 'bio', questionsAnswered: 4, questionsCorrect: 3 },
      { date: '2026-11-16', moduleId: 'bio', questionsAnswered: 5, questionsCorrect: 4 },
      { date: '2026-11-16', moduleId: 'other', questionsAnswered: 20, questionsCorrect: 20 },
    ]
    const snapshot: InsightsSnapshot = {
      schemaVersion: 1,
      isDemo: false,
      generatedAt: '2026-11-16T00:00:00.000Z',
      term: { id: 't', name: 'Term', start: '2026-08-24', end: '2026-12-26', creditsTarget: 30 },
      modules: [
        { id: 'bio', name: 'Biology', ects: 5, priority: 'high', status: 'in_progress', exam: { date: '2026-12-10' } },
      ],
      chapters: [
        { id: 'c1', moduleId: 'bio', title: 'One', order: 1, status: 'done' },
        { id: 'c2', moduleId: 'bio', title: 'Two', order: 2, status: 'done' },
        { id: 'c3', moduleId: 'bio', title: 'Three', order: 3, status: 'in_progress' },
        { id: 'c4', moduleId: 'bio', title: 'Four', order: 4, status: 'in_progress' },
        { id: 'c5', moduleId: 'bio', title: 'Five', order: 5, status: 'not_started' },
        { id: 'c6', moduleId: 'bio', title: 'Six', order: 6, status: 'not_started' },
      ],
      dailyStudy,
      dailyQuiz,
      goals: [],
    }

    const built = toExamInput(snapshot, 'bio', TODAY)
    expect(built.hoursStudied).toBe(6)
    expect(built.hoursLastWindow).toBe(3)
    expect(built.coverage).toBe(0.5)
    expect(built.quizAccuracy).toBeNull()

    const withEnoughQuiz: InsightsSnapshot = {
      ...snapshot,
      dailyQuiz: [{ date: '2026-11-16', moduleId: 'bio', questionsAnswered: 10, questionsCorrect: 8 }],
    }
    expect(toExamInput(withEnoughQuiz, 'bio', TODAY).quizAccuracy).toBeCloseTo(0.8, 5)
    expect(() => toExamInput(snapshot, 'missing', TODAY)).toThrow(RangeError)
  })
})
