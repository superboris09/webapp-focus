import { t } from '../../i18n/translate'
import type { LearningBlock } from './types.ts'
import { displayDate } from './calendar.ts'

export async function deleteLearningBlockWithConfirmation(block: LearningBlock, name: string,
  remove: (id: string) => Promise<void>, confirm: (message: string) => boolean): Promise<boolean> {
  if (!confirm(t('timetable.blocks.confirmDelete', { name, date: displayDate(block.date), start: block.startTime, end: block.endTime }))) return false
  await remove(block.id)
  return true
}
