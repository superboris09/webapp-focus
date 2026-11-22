import { GUEST_STAMP, rememberedDeviceUser, visibleTo } from '../device/deviceCopy'
import { currentWeekStart, zonedParts } from './week'
import { readDismissedWeek, readGuestReflection, reflectionStamps, type ReflectionStorage } from './guestStore'

export type NudgeDecision = { show: boolean; weekStart: string }

/**
 * The nudge is only for Friday, Saturday, and Sunday in the student's zone,
 * and only when this week's reflection is not saved. A dismissal is for that
 * Monday only. Unknown (the account could not be reached) stays quiet.
 */
export function decideNudge(input: {
  nowMs: number
  timeZone: string
  saved: boolean | null
  dismissedWeek: string | null
}): NudgeDecision {
  const weekStart = currentWeekStart(input.nowMs, input.timeZone)
  if (!weekStart) return { show: false, weekStart: '' }
  const parts = zonedParts(input.nowMs, input.timeZone)
  const weekend = parts !== null && (parts.weekday === 5 || parts.weekday === 6 || parts.weekday === 0)
  const show = weekend && input.saved === false && input.dismissedWeek !== weekStart
  return { show, weekStart }
}

export async function loadReflectionNudge(input: {
  nowMs: number
  timeZone: string
  storage: ReflectionStorage
  readMode: () => Promise<'student' | 'guest' | 'offline'>
  savedOnAccount: (weekStart: string, timeZone: string) => Promise<boolean | null>
}): Promise<NudgeDecision> {
  const weekStart = currentWeekStart(input.nowMs, input.timeZone)
  if (!weekStart) return { show: false, weekStart: '' }
  let saved: boolean | null = null
  try {
    const mode = await input.readMode()
    if (mode === 'offline') saved = null
    else if (mode === 'guest') {
      const stored = readGuestReflection(input.storage, weekStart)
      const stamp = reflectionStamps(input.storage).get(weekStart) ?? GUEST_STAMP
      saved = stored !== null && visibleTo(stamp, rememberedDeviceUser(input.storage))
    }
    else saved = await input.savedOnAccount(weekStart, input.timeZone)
  } catch {
    saved = null
  }
  return decideNudge({
    nowMs: input.nowMs,
    timeZone: input.timeZone,
    saved,
    dismissedWeek: readDismissedWeek(input.storage),
  })
}
