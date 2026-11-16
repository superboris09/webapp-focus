import { describe, expect, it } from 'vitest'
import { addDays } from './dates'
import { pickNextAction } from './nextAction'
import type { InsightsSnapshot, StudyModule } from './types'

const TODAY = '2026-11-16'

function snapshot(modules: StudyModule[], extra: Partial<InsightsSnapshot> = {}): InsightsSnapshot {
  return {
    schemaVersion: 1,
    isDemo: false,
    generatedAt: '2026-11-16T00:00:00.000Z',
    term: { id: 't', name: 'Term', start: '2026-08-24', end: '2026-12-26', creditsTarget: 30 },
    modules,
    chapters: [],
    dailyStudy: [],
    dailyQuiz: [],
    goals: [],
    ...extra,
  }
}

describe('pickNextAction', () => {
  it('17. picks the lowest upcoming score, then the nearest date, then an in-progress chapter', () => {
    const modules: StudyModule[] = [
      {
        id: 'strong',
        name: 'Biology',
        ects: 5,
        priority: 'high',
        status: 'in_progress',
        exam: { date: addDays(TODAY, 25) },
      },
      {
        id: 'later',
        name: 'History',
        ects: 5,
        priority: 'low',
        status: 'in_progress',
        exam: { date: addDays(TODAY, 40) },
      },
    ]
    const tuned = snapshot(modules, {
      dailyStudy: [
        { date: '2026-10-01', moduleId: 'strong', focusMinutes: 62 * 60, sessionsCompleted: 1, sessionsLeftEarly: 0 },
        { date: TODAY, moduleId: 'strong', focusMinutes: 28 * 60, sessionsCompleted: 1, sessionsLeftEarly: 0 },
        { date: '2026-10-01', moduleId: 'later', focusMinutes: 23 * 60, sessionsCompleted: 1, sessionsLeftEarly: 0 },
        { date: TODAY, moduleId: 'later', focusMinutes: 7 * 60, sessionsCompleted: 1, sessionsLeftEarly: 0 },
      ],
      dailyQuiz: [
        { date: TODAY, moduleId: 'strong', questionsAnswered: 50, questionsCorrect: 40 },
        { date: TODAY, moduleId: 'later', questionsAnswered: 20, questionsCorrect: 10 },
      ],
      chapters: [
        { id: 'h1', moduleId: 'later', title: 'Chapter 1', order: 1, status: 'not_started' },
        { id: 'h2', moduleId: 'later', title: 'Chapter 2', order: 2, status: 'in_progress' },
        { id: 'h3', moduleId: 'later', title: 'Chapter 3', order: 3, status: 'in_progress' },
        { id: 's1', moduleId: 'strong', title: 'Cells', order: 1, status: 'done' },
      ],
    })
    // Coverage for "later" is 0.5, not 0.3, so build chapters to hit 0.3 and a clear gap.
    tuned.chapters = [
      { id: 'h1', moduleId: 'later', title: 'Chapter 1', order: 1, status: 'done' },
      { id: 'h2', moduleId: 'later', title: 'Chapter 2', order: 2, status: 'done' },
      { id: 'h3', moduleId: 'later', title: 'Chapter 3: The long century', order: 3, status: 'in_progress' },
      { id: 'h4', moduleId: 'later', title: 'Chapter 4', order: 4, status: 'in_progress' },
      { id: 'h5', moduleId: 'later', title: 'Chapter 5', order: 5, status: 'not_started' },
      { id: 'h6', moduleId: 'later', title: 'Chapter 6', order: 6, status: 'not_started' },
      { id: 'h7', moduleId: 'later', title: 'Chapter 7', order: 7, status: 'not_started' },
      { id: 'h8', moduleId: 'later', title: 'Chapter 8', order: 8, status: 'not_started' },
      { id: 'h9', moduleId: 'later', title: 'Chapter 9', order: 9, status: 'not_started' },
      { id: 'h10', moduleId: 'later', title: 'Chapter 10', order: 10, status: 'not_started' },
      { id: 'b1', moduleId: 'strong', title: 'Cells', order: 1, status: 'done' },
      { id: 'b2', moduleId: 'strong', title: 'Membranes', order: 2, status: 'done' },
      { id: 'b3', moduleId: 'strong', title: 'Metabolism', order: 3, status: 'done' },
      { id: 'b4', moduleId: 'strong', title: 'Open', order: 4, status: 'in_progress' },
    ]
    // strong coverage = 3.5/4 = 0.875, later = (2 + 1) / 10 = 0.3
    // Hours: strong 62+28 = 90 studied, window 28. later 23+7 = 30 studied, window 7.
    const action = pickNextAction(tuned, TODAY)
    expect(action.moduleId).toBe('later')
    expect(action.chapterId).toBe('h3')
    expect(action.minutes).toBe(15)
    expect(action.message).toContain('History exam is in 40 days')
    expect(action.message).toContain('Chapter 3: The long century')

    const tied = snapshot(
      [
        { id: 'far', name: 'Far', ects: 5, priority: 'med', status: 'in_progress', exam: { date: addDays(TODAY, 50) } },
        { id: 'near', name: 'Near', ects: 5, priority: 'med', status: 'in_progress', exam: { date: addDays(TODAY, 30) } },
      ],
      {
        dailyStudy: [
          { date: '2026-10-01', moduleId: 'far', focusMinutes: 40 * 60, sessionsCompleted: 1, sessionsLeftEarly: 0 },
          { date: '2026-10-01', moduleId: 'near', focusMinutes: 40 * 60, sessionsCompleted: 1, sessionsLeftEarly: 0 },
        ],
        dailyQuiz: [
          { date: '2026-10-01', moduleId: 'far', questionsAnswered: 10, questionsCorrect: 6 },
          { date: '2026-10-01', moduleId: 'near', questionsAnswered: 10, questionsCorrect: 6 },
        ],
      },
    )
    expect(pickNextAction(tied, TODAY).moduleId).toBe('near')

    const quiet = snapshot(
      [
        { id: 'quiet', name: 'Studio', ects: 4, priority: 'low', status: 'planned' },
        { id: 'busy', name: 'Lab', ects: 4, priority: 'low', status: 'in_progress' },
      ],
      {
        dailyStudy: [
          { date: TODAY, moduleId: 'quiet', focusMinutes: 30, sessionsCompleted: 1, sessionsLeftEarly: 0 },
          { date: TODAY, moduleId: 'busy', focusMinutes: 120, sessionsCompleted: 2, sessionsLeftEarly: 0 },
        ],
        chapters: [
          { id: 'lab-1', moduleId: 'busy', title: 'Setup', order: 1, status: 'not_started' },
          { id: 'lab-2', moduleId: 'busy', title: 'Trial', order: 2, status: 'in_progress' },
        ],
      },
    )
    const practice = pickNextAction(quiet, TODAY)
    expect(practice.moduleId).toBe('busy')
    expect(practice.chapterId).toBe('lab-2')
    expect(practice.minutes).toBe(15)

    const empty = pickNextAction(snapshot([]), TODAY)
    expect(empty.moduleId).toBeNull()
    expect(empty.chapterId).toBeNull()
    expect(empty.minutes).toBe(15)
  })
})
