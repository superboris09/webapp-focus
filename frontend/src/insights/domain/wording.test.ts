import { describe, expect, it } from 'vitest'
import { writeExamThisTerm } from './examRecommendation'
import {
  chaptersSentence,
  creditsSentence,
  focusPeriodSentence,
  focusWeekSentence,
  sessionsPeriodSentence,
  formatDuration,
  formatHours,
  previousCompareLabel,
  pomodoroSentence,
  sessionsSentence,
  sleepSentence,
  weeklyNeedSentence,
} from './wording'

const BANNED = /\b(behind|failed|missed|only|streak lost)\b/i

describe('wording', () => {
  it('formats durations and hours in plain units', () => {
    expect(formatDuration(250)).toBe('4 h 10 min')
    expect(formatDuration(90)).toBe('1 h 30 min')
    expect(formatDuration(60)).toBe('1 h')
    expect(formatDuration(0)).toBe('0 min')
    expect(formatHours(1.9)).toBe('1.9 h')
    expect(formatHours(13.3)).toBe('13.3 h')
    expect(formatHours(21)).toBe('21 h')
    expect(formatHours(Number.POSITIVE_INFINITY)).toBe('exam day')
  })

  it('uses supportive words when the week is lighter', () => {
    const lighter = focusWeekSentence(90, 400, 900)
    expect(lighter).toBe('1 h 30 min this week, 10% of the goal. A lighter week is fine.')
    expect(focusWeekSentence(250, 190, 0)).toBe("4 h 10 min this week. That's 1 h more than last week.")
    expect(sessionsSentence(3, 8)).toBe('3 sessions this week. A lighter week is fine.')
    expect(sessionsSentence(9, 3)).toBe('9 sessions this week. Every start counts as showing up.')
    expect(pomodoroSentence(12, 3)).toBe('12 sessions finished, 3 ended early. Every start counts as showing up.')
    expect(pomodoroSentence(4, 0)).toBe('4 sessions finished, 0 ended early. Every start counts as showing up.')
    expect(pomodoroSentence(1, 1)).toBe('1 session finished, 1 ended early. Every start counts as showing up.')
    for (const sentence of [pomodoroSentence(12, 3), pomodoroSentence(4, 0)]) {
      expect(sentence).not.toMatch(/\b(abandoned|failed|missed|only)\b/i)
    }
    expect(focusWeekSentence(0, 0, 900)).toBe('No sessions yet this week. One short session gets this started.')
    expect(chaptersSentence(21, 10)).toBe('21 chapters done. 10 are in progress.')
    expect(creditsSentence(14, 30, 3)).toBe('14 of 30 credits this term. 16 to go across 3 modules.')
    expect(previousCompareLabel('day')).toBe('Today vs yesterday')
    expect(previousCompareLabel('week')).toBe('This week vs last')
    expect(previousCompareLabel('term')).toBe('This term vs last')
    expect(weeklyNeedSentence('Biology', 1.9, 13.3)).toBe('Biology: 1.9 h a day, 13.3 h a week.')
    expect(weeklyNeedSentence('Biology', Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY)).toContain('exam is today')
    expect(weeklyNeedSentence('Biology', 0, 0)).toContain('0 h per week')
    expect(sleepSentence(7)).toBe('Sleep averaged 7 h. Steady sleep helps focus.')
    for (const sentence of [lighter, sessionsSentence(3, 8), sleepSentence(7), creditsSentence(14, 30, 3)]) {
      expect(sentence).not.toMatch(BANNED)
    }
  })

  it('keeps the goal percent off a period that is still running', () => {
    expect(focusPeriodSentence(90, 400, 900, 'week', true)).toBe('1 h 30 min so far. The week has just started.')
    expect(focusPeriodSentence(90, 400, 900, 'week', true)).not.toContain('%')
    expect(focusPeriodSentence(30, 0, 120, 'day', true)).toBe('30 min so far. The day has just started.')
    expect(focusPeriodSentence(250, 100, 600, 'term', true)).toBe('4 h 10 min so far. The term is still going.')
    expect(focusPeriodSentence(90, 400, 900, 'week', false)).toContain('10% of the goal')
    expect(sessionsPeriodSentence(3, 8, 'week', true)).toBe('3 sessions so far. The week has just started.')
    expect(sessionsPeriodSentence(3, 8, 'day', true)).toBe('3 sessions so far. The day has just started.')
    expect(sessionsPeriodSentence(3, 8, 'term', true)).toBe('3 sessions so far. The term is still going.')
    expect(sessionsPeriodSentence(9, 3, 'week', false)).toContain('Every start counts as showing up.')
  })

  it('keeps a zero weekly need when the tracked hours already cover the plan', () => {
    const result = writeExamThisTerm({
      moduleId: 'mod',
      ects: 5,
      priority: 'med',
      examDate: '2026-12-11',
      termStart: '2026-08-24',
      today: '2026-11-16',
      hoursStudied: 140,
      hoursLastWindow: 14,
      coverage: 1,
      quizAccuracy: 0.8,
    })
    expect(result.hoursPerDayNeeded).toBe(0)
    expect(result.hoursPerWeekNeeded).toBe(0)
  })
})
