import { describe, expect, it } from 'vitest'
import { toExamInput, writeExamThisTerm } from '../domain/examRecommendation'
import { buildGlance, pomodoroThisWeek, studyPeriodSummary } from '../domain/present'
import { formatDuration } from '../domain/wording'
import { countSessions } from '../domain/sessions'
import { DEMO_SNAPSHOT, DEMO_TODAY, splitSessions } from './demoFixture'

const BANNED = /\b(behind|failed|missed|only|streak lost)\b/i

function hours(moduleId: string, start: string, end: string) {
  const minutes = DEMO_SNAPSHOT.dailyStudy
    .filter((row) => row.moduleId === moduleId && row.date >= start && row.date <= end)
    .reduce((sum, row) => sum + row.focusMinutes, 0)
  return minutes / 60
}

describe('demo fixture', () => {
  it('lands one exam on each verdict and the rollups match the reference hours', () => {
    expect(DEMO_SNAPSHOT.isDemo).toBe(true)
    expect(DEMO_SNAPSHOT.modules).toHaveLength(4)
    expect(DEMO_SNAPSHOT.modules.filter((module) => module.exam)).toHaveLength(3)
    expect(DEMO_SNAPSHOT.modules.find((module) => module.id === 'methods')?.exam).toBeUndefined()

    const scored = DEMO_SNAPSHOT.modules
      .filter((module) => module.exam)
      .map((module) => {
        const built = toExamInput(DEMO_SNAPSHOT, module.id, DEMO_TODAY)
        return { id: module.id, built, result: writeExamThisTerm(built) }
      })

    const byId = Object.fromEntries(scored.map((item) => [item.id, item]))
    expect(byId.bio.built.hoursStudied).toBe(95)
    expect(byId.bio.built.hoursLastWindow).toBe(30)
    expect(byId.bio.built.coverage).toBeCloseTo(0.75, 5)
    expect(byId.bio.built.quizAccuracy).toBeCloseTo(0.82, 5)
    expect(byId.bio.result.score).toBe(90)
    expect(byId.bio.result.verdict).toBe('likely')

    expect(byId.chem.built.hoursStudied).toBe(60)
    expect(byId.chem.built.hoursLastWindow).toBe(24)
    expect(byId.chem.built.coverage).toBeCloseTo(0.55, 5)
    expect(byId.chem.built.quizAccuracy).toBeCloseTo(0.65, 5)
    expect(byId.chem.result.requiredHours).toBe(165)
    expect(byId.chem.result.projectedHours).toBe(120)
    expect(byId.chem.result.score).toBe(65)
    expect(byId.chem.result.verdict).toBe('possible')

    expect(byId.hist.built.hoursStudied).toBe(30)
    expect(byId.hist.built.hoursLastWindow).toBe(7)
    expect(byId.hist.built.coverage).toBeCloseTo(0.3, 5)
    expect(byId.hist.built.quizAccuracy).toBeCloseTo(0.5, 5)
    expect(byId.hist.result.projectedHours).toBe(50)
    expect(byId.hist.result.score).toBe(37)
    expect(byId.hist.result.verdict).toBe('postpone')
    expect(byId.hist.result.hoursPerDayNeeded).toBeCloseTo(2.7, 1)

    expect(scored.map((item) => item.result.verdict).sort()).toEqual(['likely', 'possible', 'postpone'])
    for (const item of scored) {
      expect(item.result.reasons.every((reason) => !BANNED.test(reason.message))).toBe(true)
    }

    expect(hours('bio', '2026-11-03', DEMO_TODAY)).toBe(30)
    expect(hours('chem', '2026-11-03', DEMO_TODAY)).toBe(24)
    expect(hours('hist', '2026-11-03', DEMO_TODAY)).toBe(7)
  })

  it('includes a light week and a lighter current week', () => {
    const glance = buildGlance(DEMO_SNAPSHOT, DEMO_TODAY)
    expect(glance.focusSentence).toBe('1 h 30 min so far. The week has just started.')
    expect(glance.focusSentence).not.toContain('%')
    expect(glance.lightWeekSentence).toContain('5 Oct')
    expect(glance.lightWeekSentence).toContain('A lighter week is fine.')
    const light = DEMO_SNAPSHOT.dailyStudy
      .filter((row) => row.date >= '2026-10-05' && row.date <= '2026-10-11')
      .reduce((sum, row) => sum + row.focusMinutes, 0)
    const next = DEMO_SNAPSHOT.dailyStudy
      .filter((row) => row.date >= '2026-10-12' && row.date <= '2026-10-18')
      .reduce((sum, row) => sum + row.focusMinutes, 0)
    expect(light).toBeLessThan(180)
    expect(next).toBeGreaterThan(light)
    expect(DEMO_SNAPSHOT.health?.length).toBeGreaterThan(0)
    const sleep = DEMO_SNAPSHOT.health?.map((day) => day.sleepMinutes ?? 0) ?? []
    expect(sleep.every((minutes) => minutes >= 372 && minutes <= 480)).toBe(true)
    expect(new Set(sleep).size).toBeGreaterThan(1)
  })

  it('splits each day into finished and ended-early sessions that add up to the old total', () => {
    let finished = 0
    let endedEarly = 0
    for (const row of DEMO_SNAPSHOT.dailyStudy) {
      const total = row.focusMinutes <= 0 ? 0 : Math.max(1, Math.round(row.focusMinutes / 25))
      const split = splitSessions(total, row.date)
      expect(row.sessionsCompleted).toBe(split.finished)
      expect(row.sessionsLeftEarly).toBe(split.leftEarly)
      expect(row.sessionsCompleted + row.sessionsLeftEarly).toBe(total)
      finished += row.sessionsCompleted
      endedEarly += row.sessionsLeftEarly
    }
    expect(endedEarly).toBeGreaterThan(0)
    expect(DEMO_SNAPSHOT.dailyStudy.some((row) => row.sessionsLeftEarly === 0)).toBe(true)
    const week = countSessions(DEMO_SNAPSHOT.dailyStudy, '2026-11-16', '2026-11-16')
    expect(week).toEqual({ finished: 2, endedEarly: 1, total: 3 })
    expect(pomodoroThisWeek(DEMO_SNAPSHOT, DEMO_TODAY).sentence).toBe(
      '2 sessions finished, 1 ended early. Every start counts as showing up.',
    )
    expect(finished + endedEarly).toBeGreaterThan(week.total)
  })

  it('matches the study headline to the selected period', () => {
    const week = studyPeriodSummary(DEMO_SNAPSHOT, DEMO_TODAY, 'week')
    const term = studyPeriodSummary(DEMO_SNAPSHOT, DEMO_TODAY, 'term')
    expect(formatDuration(week.minutes)).toBe('1 h 30 min')
    expect(week.sentence.startsWith('1 h 30 min')).toBe(true)
    expect(term.minutes).toBeGreaterThan(week.minutes)
    expect(term.sentence.startsWith(formatDuration(term.minutes))).toBe(true)
    expect(term.sentence).not.toContain('1 h 30 min')
  })
})