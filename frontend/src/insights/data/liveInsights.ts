import type { StudyModule as TimetableModule } from '../../modules/module.types'
import type { LearningActivityDocument } from '../../timetable/learning-activity/types'
import type { LearningBlock } from '../../timetable/learning-blocks/types'
import type { StudySession } from '../../timetable/sessions/types'
import type {
  Chapter,
  ChapterStatus,
  DailyStudyRollup,
  InsightsSnapshot,
  ModuleStatus,
  Priority,
  StudyModule,
  WeeklyGoal,
} from '../domain/types'
import type { BackendPerformance } from './backendPerformance'
import { emptyBackendPerformance } from './backendPerformance'
import { percentOf } from './percent'
import type { TimetableFacts } from './timetableFacts'

const ISO = /^\d{4}-\d{2}-\d{2}$/

export function emptySnapshot(today: string, generatedAt = new Date().toISOString()): InsightsSnapshot {
  const year = today.slice(0, 4)
  return {
    schemaVersion: 1,
    isDemo: false,
    generatedAt,
    term: {
      id: `term-${year}`,
      name: year,
      start: today,
      end: today,
      creditsTarget: 0,
    },
    modules: [],
    chapters: [],
    dailyStudy: [],
    dailyQuiz: [],
    goals: [],
    checkIns: [],
  }
}

/**
 * Builds the Performance snapshot from this student's Pomodoro, notes, and
 * check-in rows plus the timetable stored in this browser.
 * Deleted timetable tasks drop out of the task counts. Hours already recorded
 * still count. A missing module is labeled rather than crashing the page.
 */
export function buildLiveSnapshot(input: {
  today: string
  backend: BackendPerformance | null
  timetable: TimetableFacts
}): InsightsSnapshot {
  const backend = input.backend ?? emptyBackendPerformance(input.today, 'UTC')
  const today = ISO.test(input.today) ? input.today : backend.today
  const liveModules = input.timetable.modules
  const deletedBlockIds = deletedTaskIds(input.timetable.activity)
  const liveBlocks = input.timetable.activity.blocks.filter((block) => !deletedBlockIds.has(block.id))

  const daily = new Map<string, DailyStudyRollup>()
  const add = (row: DailyStudyRollup) => {
    const key = `${row.date}|${row.moduleId ?? ''}|${row.source ?? ''}`
    const current = daily.get(key)
    if (!current) {
      daily.set(key, { ...row })
      return
    }
    current.focusMinutes += row.focusMinutes
    current.sessionsCompleted += row.sessionsCompleted
    current.sessionsLeftEarly += row.sessionsLeftEarly
  }

  const links = backend.links ?? []
  if (links.length === 0) {
    for (const row of backend.daily) {
      if (!ISO.test(row.date)) continue
      if (row.pomodoroMinutes > 0 || row.pomodoroFinished > 0 || row.pomodoroEndedEarly > 0) {
        add({
          date: row.date,
          moduleId: null,
          source: 'pomodoro',
          focusMinutes: Math.max(0, row.pomodoroMinutes),
          sessionsCompleted: Math.max(0, row.pomodoroFinished),
          sessionsLeftEarly: Math.max(0, row.pomodoroEndedEarly),
        })
      }
      if (row.notesMinutes > 0) {
        add({
          date: row.date,
          moduleId: null,
          source: 'notes',
          focusMinutes: Math.max(0, row.notesMinutes),
          sessionsCompleted: 0,
          sessionsLeftEarly: 0,
        })
      }
    }
  } else {
    const used = new Map<string, { pomodoro: number; notes: number }>()
    for (const row of links) {
      if (!ISO.test(row.date)) continue
      const moduleId = resolveModuleId(row.moduleId, row.taskId, input.timetable)
      const bucket = used.get(row.date) ?? { pomodoro: 0, notes: 0 }
      if (row.pomodoroMinutes > 0 || row.pomodoroFinished > 0 || row.pomodoroEndedEarly > 0) {
        add({
          date: row.date,
          moduleId,
          source: 'pomodoro',
          focusMinutes: Math.max(0, row.pomodoroMinutes),
          sessionsCompleted: Math.max(0, row.pomodoroFinished),
          sessionsLeftEarly: Math.max(0, row.pomodoroEndedEarly),
        })
        bucket.pomodoro += Math.max(0, row.pomodoroMinutes)
      }
      if (row.notesMinutes > 0) {
        add({
          date: row.date,
          moduleId,
          source: 'notes',
          focusMinutes: Math.max(0, row.notesMinutes),
          sessionsCompleted: 0,
          sessionsLeftEarly: 0,
        })
        bucket.notes += Math.max(0, row.notesMinutes)
      }
      used.set(row.date, bucket)
    }
    for (const row of backend.daily) {
      if (!ISO.test(row.date)) continue
      const bucket = used.get(row.date) ?? { pomodoro: 0, notes: 0 }
      const pomodoroGap = Math.max(0, row.pomodoroMinutes - bucket.pomodoro)
      const notesGap = Math.max(0, row.notesMinutes - bucket.notes)
      if (pomodoroGap > 0) {
        add({
          date: row.date,
          moduleId: null,
          source: 'pomodoro',
          focusMinutes: pomodoroGap,
          sessionsCompleted: 0,
          sessionsLeftEarly: 0,
        })
      }
      if (notesGap > 0) {
        add({
          date: row.date,
          moduleId: null,
          source: 'notes',
          focusMinutes: notesGap,
          sessionsCompleted: 0,
          sessionsLeftEarly: 0,
        })
      }
    }
  }

  for (const session of input.timetable.activity.sessions) {
    for (const part of session.allocations) {
      if (!ISO.test(part.date) || !Number.isFinite(part.minutes) || part.minutes <= 0) continue
      add({
        date: part.date,
        moduleId: part.moduleId,
        source: 'timetable',
        focusMinutes: part.minutes,
        sessionsCompleted: 0,
        sessionsLeftEarly: 0,
      })
    }
  }

  const progressByModule = moduleProgress(input.timetable.activity.sessions)
  const hoursByModule = hoursForModules([...daily.values()])
  const modules: StudyModule[] = liveModules.map((module) =>
    toInsightModule(module, progressByModule.get(module.id) ?? 0, hoursByModule.get(module.id) ?? 0, today),
  )

  const studiedTasks = linkedTaskIds(links, backend.notes)
  const chapters: Chapter[] = [
    ...liveBlocks.map((block, index) => {
      const chapter = blockChapter(block, index, input.timetable.activity.sessions)
      if (chapter.status === 'not_started' && studiedTasks.has(block.id)) {
        return { ...chapter, status: 'in_progress' as const }
      }
      return chapter
    }),
    ...backend.notes.map((note, index) => ({
      id: `note-${note.id}`,
      moduleId: note.moduleId ?? note.topicId ?? 'notes',
      title: note.name,
      order: liveBlocks.length + index + 1,
      status: note.status,
    })),
  ]

  const dates = [
    today,
    ...[...daily.values()].map((row) => row.date),
    ...liveModules.flatMap((module) => (module.examDate ? [module.examDate] : [])),
  ].filter((date) => ISO.test(date))
  const year = today.slice(0, 4)
  const start = dates.reduce((min, date) => (date < min ? date : min), today)
  const end = dates.reduce((max, date) => (date > max ? date : max), today)
  const creditsTarget = modules.reduce((sum, module) => sum + module.ects, 0)

  return {
    schemaVersion: 1,
    isDemo: false,
    generatedAt: backend.generatedAt,
    term: {
      id: `term-${year}`,
      name: year,
      start,
      end,
      creditsTarget,
    },
    modules,
    chapters,
    dailyStudy: [...daily.values()].sort((left, right) => (left.date < right.date ? -1 : 1)),
    dailyQuiz: [],
    goals: weeklyGoals(input.timetable.activity),
    checkIns: backend.checkIns.map((item) => ({
      date: item.date,
      energy: item.energy,
      moduleId: item.moduleId ?? null,
      taskId: item.taskId ?? null,
    })),
  }
}

function resolveModuleId(moduleId: string | null, taskId: string | null, timetable: TimetableFacts): string | null {
  if (moduleId) return moduleId
  if (!taskId) return null
  const live = timetable.activity.blocks.find((block) => block.id === taskId)
  if (live) return live.moduleId
  const archived = timetable.activity.archivedBlocks.find((entry) => entry.block.id === taskId)
  return archived?.block.moduleId ?? null
}

function linkedTaskIds(
  links: BackendPerformance['links'],
  notes: BackendPerformance['notes'],
): Set<string> {
  const ids = new Set<string>()
  for (const row of links) {
    if (!row.taskId) continue
    if (row.pomodoroMinutes > 0 || row.notesMinutes > 0) ids.add(row.taskId)
  }
  for (const note of notes) {
    if (note.taskId && (note.status === 'in_progress' || note.status === 'done' || note.maxPercent > 0)) {
      ids.add(note.taskId)
    }
  }
  return ids
}

export function taskCompletionPercent(chapters: readonly Chapter[]): number {
  if (chapters.length === 0) return 0
  const weighted = chapters.reduce((sum, chapter) => {
    if (chapter.status === 'done') return sum + 1
    if (chapter.status === 'in_progress') return sum + 0.5
    return sum
  }, 0)
  return percentOf(weighted, chapters.length)
}

function deletedTaskIds(activity: LearningActivityDocument): Set<string> {
  const ids = new Set<string>()
  for (const entry of activity.archivedBlocks) {
    if (entry.reason === 'deleted') ids.add(entry.block.id)
  }
  return ids
}

function moduleProgress(sessions: readonly StudySession[]): Map<string, number> {
  const latest = new Map<string, number>()
  for (const session of sessions) {
    const values = [
      session.feedback?.moduleProgressPercent,
      ...session.allocations.map((part) => part.feedback?.moduleProgressPercent),
    ]
    for (const part of session.allocations) {
      for (const value of values) {
        if (typeof value !== 'number' || !Number.isFinite(value)) continue
        const current = latest.get(part.moduleId) ?? 0
        if (value > current) latest.set(part.moduleId, value)
      }
    }
    if (session.kind === 'planned') {
      const value = session.feedback?.moduleProgressPercent
      if (typeof value === 'number' && Number.isFinite(value)) {
        const current = latest.get(session.planned.moduleId) ?? 0
        if (value > current) latest.set(session.planned.moduleId, value)
      }
    }
  }
  return latest
}

function hoursForModules(rows: readonly DailyStudyRollup[]): Map<string, number> {
  const hours = new Map<string, number>()
  for (const row of rows) {
    if (!row.moduleId) continue
    hours.set(row.moduleId, (hours.get(row.moduleId) ?? 0) + row.focusMinutes / 60)
  }
  return hours
}

function toInsightModule(
  module: TimetableModule,
  progress: number,
  hours: number,
  today: string,
): StudyModule {
  const status = moduleStatus(progress, hours, module.examDate, today)
  const insight: StudyModule = {
    id: module.id,
    name: module.name,
    ects: module.creditPoints,
    priority: priorityOf(module.difficulty),
    status,
  }
  if (module.examDate) insight.exam = { date: module.examDate }
  return insight
}

function moduleStatus(progress: number, hours: number, examDate: string | null, today: string): ModuleStatus {
  if (progress >= 100) return 'done'
  if (progress > 0 || hours > 0) return 'in_progress'
  if (examDate && examDate < today) return 'in_progress'
  return 'planned'
}

function priorityOf(difficulty: TimetableModule['difficulty']): Priority {
  if (difficulty === 'hard') return 'high'
  if (difficulty === 'easy') return 'low'
  return 'med'
}

function blockChapter(block: LearningBlock, index: number, sessions: readonly StudySession[]): Chapter {
  return {
    id: block.id,
    moduleId: block.moduleId,
    title: block.goal.trim() || `Task ${index + 1}`,
    order: index + 1,
    status: blockStatus(block.id, sessions),
  }
}

function blockStatus(blockId: string, sessions: readonly StudySession[]): ChapterStatus {
  let partial = false
  for (const session of sessions) {
    if (session.kind !== 'planned' || session.planned.blockId !== blockId) continue
    if (session.outcome === 'completed') return 'done'
    if (session.outcome === 'partial') partial = true
  }
  return partial ? 'in_progress' : 'not_started'
}

function weeklyGoals(activity: LearningActivityDocument): WeeklyGoal[] {
  const goals: WeeklyGoal[] = []
  for (const snapshot of activity.weeklyGoalSnapshots) {
    if (!ISO.test(snapshot.weekStart)) continue
    let minutes = 0
    let known = false
    for (const target of snapshot.targets) {
      if (typeof target.minutes === 'number' && Number.isFinite(target.minutes) && target.minutes > 0) {
        minutes += target.minutes
        known = true
      }
    }
    if (known) goals.push({ weekStart: snapshot.weekStart, focusMinutesGoal: minutes })
  }
  return goals
}
