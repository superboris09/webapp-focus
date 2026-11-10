import type { LearningBlock } from './types.ts'
import { displayDate } from './calendar.ts'

export async function deleteLearningBlockWithConfirmation(block: LearningBlock, name: string,
  remove: (id: string) => Promise<void>, confirm: (message: string) => boolean): Promise<boolean> {
  if (!confirm(`Lernblock „${name}“ am ${displayDate(block.date)} von ${block.startTime} bis ${block.endTime} endgültig löschen?`)) return false
  await remove(block.id)
  return true
}
