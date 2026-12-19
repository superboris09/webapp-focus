import { minutes } from './calendar'
import type { LearningBlockInput } from './types'

export function blockWithDuration(values: LearningBlockInput, duration: number): LearningBlockInput | null {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(values.startTime) || !Number.isInteger(duration) || duration <= 0) return null
  const end = minutes(values.startTime) + duration
  if (end >= 24 * 60) return null // Saved blocks must end on the same calendar day.
  return { ...values, endTime: `${String(Math.floor(end / 60)).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}` }
}
