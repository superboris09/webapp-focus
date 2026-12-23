import type { StudyModule } from '../../modules/module.types.ts'
import type { LearningBlock } from './types.ts'
import { weekDays } from './calendar.ts'
import { t } from '../../i18n/translate'

export function blocksForWeek(blocks: readonly LearningBlock[], date: string): LearningBlock[] {
  const days = weekDays(date)
  return blocks.filter(block => block.date >= days[0] && block.date <= days[6])
    .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime))
}

export function blockModuleName(block: LearningBlock, modules: readonly StudyModule[]): string {
  return modules.find(module => module.id === block.moduleId)?.name ?? t('timetable.deletedModule')
}
