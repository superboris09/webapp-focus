import { t } from '../i18n/translate'
import { readTimetableFacts, type TimetableFacts } from '../insights/data/timetableFacts'

export type StudyLinkValue = {
  moduleId: string | null
  taskId: string | null
}

export type StudyLinkOption = {
  id: string
  label: string
  moduleId: string
}

export const EMPTY_STUDY_LINK: StudyLinkValue = { moduleId: null, taskId: null }

export function studyLinkOptions(facts: TimetableFacts = readTimetableFacts()): {
  modules: Array<{ id: string; name: string }>
  tasks: StudyLinkOption[]
} {
  const deleted = new Set(
    facts.activity.archivedBlocks.filter((entry) => entry.reason === 'deleted').map((entry) => entry.block.id),
  )
  return {
    modules: facts.modules.map((module) => ({ id: module.id, name: module.name })),
    tasks: facts.activity.blocks
      .filter((block) => !deleted.has(block.id))
      .map((block) => ({
        id: block.id,
        moduleId: block.moduleId,
        label: block.goal.trim() || t('timetable.studyLink.untitled'),
      })),
  }
}

export function tasksForModule(tasks: readonly StudyLinkOption[], moduleId: string | null): StudyLinkOption[] {
  if (!moduleId) return [...tasks]
  return tasks.filter((task) => task.moduleId === moduleId)
}

export function labelForLink(
  value: StudyLinkValue,
  facts: TimetableFacts = readTimetableFacts(),
): string {
  const options = studyLinkOptions(facts)
  const moduleName = options.modules.find((module) => module.id === value.moduleId)?.name
  const task = options.tasks.find((item) => item.id === value.taskId)
  if (moduleName && task) return `${moduleName} · ${task.label}`
  if (moduleName) return moduleName
  if (task) return task.label
  if (value.moduleId || value.taskId) return t('timetable.studyLink.deleted')
  return t('timetable.studyLink.general')
}
