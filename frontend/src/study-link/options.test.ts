import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { emptyActivityDocument } from '../timetable/learning-activity/types'
import { labelForLink, studyLinkOptions, tasksForModule } from './options'
import { resetLanguageForTests } from '../i18n/language'

beforeEach(() => resetLanguageForTests('en'))
afterEach(() => resetLanguageForTests('en'))

const facts = {
  modules: [
    {
      id: 'bio',
      name: 'Biology',
      examDate: null,
      creditPoints: 5,
      examAttempt: 1,
      difficulty: 'medium' as const,
      createdAt: '2026-09-01T00:00:00.000Z',
      updatedAt: '2026-09-01T00:00:00.000Z',
    },
  ],
  activity: {
    ...emptyActivityDocument(),
    blocks: [
      {
        id: 'task-1',
        moduleId: 'bio',
        date: '2026-12-20',
        startTime: '09:00',
        endTime: '10:00',
        goal: 'Read chapter 2',
        source: 'manual' as const,
        createdAt: '2026-12-20T08:00:00.000Z',
        updatedAt: '2026-12-20T08:00:00.000Z',
      },
    ],
  },
}

describe('study link options', () => {
  it('lists modules and live tasks, and keeps an empty timetable unobtrusive', () => {
    expect(studyLinkOptions({ modules: [], activity: emptyActivityDocument() })).toEqual({ modules: [], tasks: [] })
    const options = studyLinkOptions(facts)
    expect(options.modules).toEqual([{ id: 'bio', name: 'Biology' }])
    expect(tasksForModule(options.tasks, 'bio')).toHaveLength(1)
    expect(labelForLink({ moduleId: null, taskId: null }, facts)).toBe('General / No task linked')
    expect(labelForLink({ moduleId: 'bio', taskId: 'task-1' }, facts)).toBe('Biology · Read chapter 2')
    expect(labelForLink({ moduleId: 'gone', taskId: null }, facts)).toBe('Deleted subject or task')
  })
})
