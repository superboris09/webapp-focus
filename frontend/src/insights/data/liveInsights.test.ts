import { describe, expect, it } from 'vitest'
import { emptyActivityDocument } from '../../timetable/learning-activity/types'
import type { LearningBlock } from '../../timetable/learning-blocks/types'
import type { StudySession } from '../../timetable/sessions/types'
import { buildGlance, chapterSlices, focusShare } from '../domain/present'
import { emptyBackendPerformance, type BackendPerformance } from './backendPerformance'
import { buildLiveSnapshot, emptySnapshot, taskCompletionPercent } from './liveInsights'
import { percentOf } from './percent'
import type { TimetableFacts } from './timetableFacts'

const TODAY = '2026-12-20'

function facts( partial: Partial<TimetableFacts> = {}): TimetableFacts {
  return {
    modules: partial.modules ?? [],
    activity: partial.activity ?? emptyActivityDocument(),
  }
}

function block(id: string, moduleId: string): LearningBlock {
  return {
    id,
    moduleId,
    date: TODAY,
    startTime: '09:00',
    endTime: '10:00',
    goal: 'Read chapter 2',
    source: 'manual',
    createdAt: '2026-12-20T08:00:00.000Z',
    updatedAt: '2026-12-20T08:00:00.000Z',
  }
}

describe('percentOf', () => {
  it('returns 0 when dividing by zero', () => {
    expect(percentOf(5, 0)).toBe(0)
    expect(percentOf(0, 0)).toBe(0)
    expect(taskCompletionPercent([])).toBe(0)
  })
})

describe('empty Performance snapshot', () => {
  it('shows zeros and no demo flag', () => {
    const snapshot = emptySnapshot(TODAY)
    expect(snapshot.isDemo).toBe(false)
    const glance = buildGlance(snapshot, TODAY)
    expect(glance.focusMinutes).toBe(0)
    expect(glance.sessions).toBe(0)
    expect(glance.chaptersDone).toBe(0)
    expect(glance.nextExamDays).toBe(0)
    expect(focusShare(snapshot, TODAY, 'week')).toEqual([])
    expect(chapterSlices(snapshot)).toEqual([])
    expect(snapshot.term.start).toBe(TODAY)
  })
})

describe('buildLiveSnapshot', () => {
  it('adds Pomodoro minutes, finished sessions, notes hours, and check-ins', () => {
    const backend: BackendPerformance = {
      ...emptyBackendPerformance(TODAY, 'UTC'),
      daily: [
        {
          date: TODAY,
          pomodoroMinutes: 50,
          pomodoroFinished: 2,
          pomodoroEndedEarly: 1,
          notesMinutes: 20,
          checkIns: 1,
        },
      ],
      notes: [
        {
          id: 'n1',
          name: 'Lecture',
          topicId: null,
          topicName: null,
          maxPercent: 100,
          status: 'done',
        },
      ],
      checkIns: [{ id: 'c1', date: TODAY, energy: 'great', mood: null }],
    }
    const snapshot = buildLiveSnapshot({ today: TODAY, backend, timetable: facts() })
    const glance = buildGlance(snapshot, TODAY)
    expect(glance.focusMinutes).toBe(70)
    expect(glance.sessions).toBe(3)
    expect(glance.chaptersDone).toBe(1)
    expect(snapshot.checkIns).toHaveLength(1)
    expect(focusShare(snapshot, TODAY, 'week')).toEqual([
      { label: 'Pomodoro', value: 50 / 60 },
      { label: 'Notes', value: 20 / 60 },
    ])
  })

  it('counts timetable hours and completed tasks, and drops deleted tasks', () => {
    const live = block('keep', 'bio')
    const gone = block('gone', 'bio')
    const session: StudySession = {
      id: 's1',
      revision: 1,
      commandId: 'c1',
      createdAt: '2026-12-20T10:00:00.000Z',
      updatedAt: '2026-12-20T10:00:00.000Z',
      kind: 'planned',
      planned: { ...live, blockId: live.id, timeZone: 'UTC' },
      outcome: 'completed',
      allocations: [
        {
          id: 'a1',
          moduleId: 'bio',
          date: TODAY,
          timeZone: 'UTC',
          minutes: 45,
          startedAt: null,
          endedAt: null,
          taskId: live.id,
          materialId: null,
          feedback: null,
        },
      ],
      feedback: { understanding: 4, moduleProgressPercent: 40, note: '' },
    }
    const snapshot = buildLiveSnapshot({
      today: TODAY,
      backend: emptyBackendPerformance(TODAY, 'UTC'),
      timetable: facts({
        modules: [
          {
            id: 'bio',
            name: 'Biology',
            examDate: '2026-12-28',
            creditPoints: 5,
            examAttempt: 1,
            difficulty: 'medium',
            createdAt: '2026-09-01T00:00:00.000Z',
            updatedAt: '2026-09-01T00:00:00.000Z',
          },
        ],
        activity: {
          ...emptyActivityDocument(),
          blocks: [live],
          archivedBlocks: [{ block: gone, archivedAt: '2026-12-19T00:00:00.000Z', reason: 'deleted' }],
          sessions: [session],
        },
      }),
    })
    expect(snapshot.chapters.map((chapter) => chapter.id)).toEqual(['keep', ])
    expect(snapshot.chapters[0]?.status).toBe('done')
    expect(buildGlance(snapshot, TODAY).focusMinutes).toBe(45)
    expect(buildGlance(snapshot, TODAY).nextExamDays).toBe(8)
    expect(focusShare(snapshot, TODAY, 'week')).toEqual([{ label: 'Biology', value: 0.75 }])
    expect(snapshot.modules[0]?.status).toBe('in_progress')
    expect(snapshot.term.start).toBe(TODAY)
  })

  it('keeps hours for a deleted module without throwing', () => {
    const snapshot = buildLiveSnapshot({
      today: TODAY,
      backend: emptyBackendPerformance(TODAY, 'UTC'),
      timetable: facts({
        modules: [],
        activity: {
          ...emptyActivityDocument(),
          sessions: [
            {
              id: 's2',
              revision: 1,
              commandId: 'c2',
              createdAt: '2026-12-20T10:00:00.000Z',
              updatedAt: '2026-12-20T10:00:00.000Z',
              kind: 'spontaneous',
              planned: null,
              outcome: null,
              allocations: [
                {
                  id: 'a2',
                  moduleId: 'missing',
                  date: TODAY,
                  timeZone: 'America/New_York',
                  minutes: 30,
                  startedAt: null,
                  endedAt: null,
                  taskId: null,
                  materialId: null,
                  feedback: null,
                },
              ],
              feedback: null,
            },
          ],
        },
      }),
    })
    expect(buildGlance(snapshot, TODAY).focusMinutes).toBe(30)
    expect(focusShare(snapshot, TODAY, 'week')).toEqual([{ label: 'Deleted module', value: 0.5 }])
  })

  it('rolls linked Pomodoro and notes into the subject without counting them twice', () => {
    const backend: BackendPerformance = {
      ...emptyBackendPerformance(TODAY, 'UTC'),
      daily: [
        {
          date: TODAY,
          pomodoroMinutes: 40,
          pomodoroFinished: 1,
          pomodoroEndedEarly: 1,
          notesMinutes: 20,
          checkIns: 2,
        },
      ],
      links: [
        {
          date: TODAY,
          moduleId: 'bio',
          taskId: 'keep',
          pomodoroMinutes: 30,
          pomodoroFinished: 1,
          pomodoroEndedEarly: 0,
          notesMinutes: 15,
          checkIns: 1,
        },
        {
          date: TODAY,
          moduleId: null,
          taskId: null,
          pomodoroMinutes: 10,
          pomodoroFinished: 0,
          pomodoroEndedEarly: 1,
          notesMinutes: 5,
          checkIns: 1,
        },
      ],
      notes: [
        {
          id: 'n1',
          name: 'Lecture',
          topicId: null,
          topicName: null,
          maxPercent: 40,
          status: 'in_progress',
          moduleId: 'bio',
          taskId: 'keep',
        },
      ],
      checkIns: [
        { id: 'c1', date: TODAY, energy: 'great', mood: null, moduleId: 'bio', taskId: 'keep' },
        { id: 'c2', date: TODAY, energy: 'okay', mood: null, moduleId: null, taskId: null },
      ],
    }
    const snapshot = buildLiveSnapshot({
      today: TODAY,
      backend,
      timetable: facts({
        modules: [
          {
            id: 'bio',
            name: 'Biology',
            examDate: null,
            creditPoints: 5,
            examAttempt: 1,
            difficulty: 'medium',
            createdAt: '2026-09-01T00:00:00.000Z',
            updatedAt: '2026-09-01T00:00:00.000Z',
          },
        ],
        activity: {
          ...emptyActivityDocument(),
          blocks: [block('keep', 'bio')],
        },
      }),
    })
    expect(buildGlance(snapshot, TODAY).focusMinutes).toBe(60)
    expect(focusShare(snapshot, TODAY, 'week')).toEqual([
      { label: 'Biology', value: 45 / 60 },
      { label: 'Pomodoro', value: 10 / 60 },
      { label: 'Notes', value: 5 / 60 },
    ])
    expect(snapshot.chapters.find((chapter) => chapter.id === 'keep')?.status).toBe('in_progress')
    expect(snapshot.checkIns?.filter((item) => item.moduleId === 'bio')).toHaveLength(1)
  })

  it('keeps hours for a deleted linked task and a missing module', () => {
    const snapshot = buildLiveSnapshot({
      today: TODAY,
      backend: {
        ...emptyBackendPerformance(TODAY, 'America/New_York'),
        daily: [
          {
            date: TODAY,
            pomodoroMinutes: 15,
            pomodoroFinished: 1,
            pomodoroEndedEarly: 0,
            notesMinutes: 0,
            checkIns: 0,
          },
        ],
        links: [
          {
            date: TODAY,
            moduleId: 'gone',
            taskId: 'gone-task',
            pomodoroMinutes: 15,
            pomodoroFinished: 1,
            pomodoroEndedEarly: 0,
            notesMinutes: 0,
            checkIns: 0,
          },
        ],
      },
      timetable: facts({
        modules: [],
        activity: {
          ...emptyActivityDocument(),
          archivedBlocks: [
            {
              block: block('gone-task', 'gone'),
              archivedAt: '2026-12-19T00:00:00.000Z',
              reason: 'deleted',
            },
          ],
        },
      }),
    })
    expect(buildGlance(snapshot, TODAY).focusMinutes).toBe(15)
    expect(focusShare(snapshot, TODAY, 'week')).toEqual([{ label: 'Deleted module', value: 0.25 }])
  })
})
