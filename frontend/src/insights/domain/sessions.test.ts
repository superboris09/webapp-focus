import { describe, expect, it } from 'vitest'
import { toExamInput, writeExamThisTerm } from './examRecommendation'
import { countSessions } from './sessions'
import type { DailyStudyRollup, InsightsSnapshot } from './types'
import { pomodoroSentence } from './wording'

const TODAY = '2026-11-16'

function row(partial: Partial<DailyStudyRollup> & Pick<DailyStudyRollup, 'sessionsCompleted' | 'sessionsLeftEarly'>): DailyStudyRollup {
  return {
    date: TODAY,
    moduleId: 'bio',
    focusMinutes: 25,
    ...partial,
  }
}

describe('countSessions', () => {
  it('adds finished and ended-early sessions inside the range', () => {
    const rows = [
      row({ date: '2026-11-16', sessionsCompleted: 2, sessionsLeftEarly: 1, focusMinutes: 70 }),
      row({ date: '2026-11-16', moduleId: 'chem', sessionsCompleted: 1, sessionsLeftEarly: 0, focusMinutes: 25 }),
      row({ date: '2026-11-09', sessionsCompleted: 4, sessionsLeftEarly: 2, focusMinutes: 100 }),
      row({ date: '2026-11-02', sessionsCompleted: 9, sessionsLeftEarly: 9, focusMinutes: 200 }),
    ]
    expect(countSessions(rows, '2026-11-10', TODAY)).toEqual({ finished: 3, endedEarly: 1, total: 4 })
    expect(countSessions(rows, '2026-11-02', TODAY)).toEqual({ finished: 16, endedEarly: 12, total: 28 })
  })

  it('reports zero ended-early sessions without changing the total', () => {
    const rows = [
      row({ sessionsCompleted: 2, sessionsLeftEarly: 0 }),
      row({ moduleId: 'chem', sessionsCompleted: 1, sessionsLeftEarly: 0 }),
    ]
    const counts = countSessions(rows, TODAY, TODAY)
    expect(counts).toEqual({ finished: 3, endedEarly: 0, total: 3 })
    expect(counts.total).toBe(counts.finished + counts.endedEarly)
    expect(pomodoroSentence(counts.finished, counts.endedEarly)).toBe(
      '3 sessions finished, 0 ended early. Every start counts as showing up.',
    )
  })

  it('does not change the exam score when ended-early sessions change', () => {
    const shared = {
      schemaVersion: 1 as const,
      isDemo: false,
      generatedAt: '2026-11-16T00:00:00.000Z',
      term: { id: 't', name: 'Term', start: '2026-08-24', end: '2026-12-26', creditsTarget: 30 },
      modules: [
        {
          id: 'bio',
          name: 'Biology',
          ects: 5,
          priority: 'high' as const,
          status: 'in_progress' as const,
          exam: { date: '2026-12-10' },
        },
      ],
      chapters: [{ id: 'c1', moduleId: 'bio', title: 'Cells', order: 1, status: 'done' as const }],
      dailyQuiz: [{ date: TODAY, moduleId: 'bio', questionsAnswered: 10, questionsCorrect: 8 }],
      goals: [],
    }
    const study = (leftEarly: number): DailyStudyRollup[] => [
      { date: TODAY, moduleId: 'bio', focusMinutes: 120, sessionsCompleted: 4, sessionsLeftEarly: leftEarly },
    ]
    const snapshot = (leftEarly: number): InsightsSnapshot => ({ ...shared, dailyStudy: study(leftEarly) })
    const calm = toExamInput(snapshot(0), 'bio', TODAY)
    const early = toExamInput(snapshot(7), 'bio', TODAY)
    expect(early.hoursStudied).toBe(calm.hoursStudied)
    expect(early.hoursLastWindow).toBe(calm.hoursLastWindow)
    expect(writeExamThisTerm(early)).toEqual(writeExamThisTerm(calm))
  })
})
