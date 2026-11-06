/**
 * Planning.
 *
 * This module owns week commands and focus-session commands.
 * ProposeWeek, AcceptWeek, and RebalanceWeek are not implemented.
 * StartFocusSession and EndFocusSession are in-memory for this process only.
 * Sessions are not persisted and disappear on restart. Rows will later
 * belong to the logged-in student. There is no auth in this slice.
 */

import { endFocusSession, getFocusSession, startFocusSession } from './focus-session'

export { FocusSessionError, endFocusSession, getFocusSession, startFocusSession } from './focus-session'

export type {
  FocusSessionErrorCode,
  FocusSessionSnapshot,
  FocusSessionStatus,
  RunningFocusSession,
  StoppedFocusSession,
} from './focus-session'

export const planningCommands = [
  'ProposeWeek',
  'AcceptWeek',
  'StartFocusSession',
  'EndFocusSession',
  'RebalanceWeek',
] as const

export const planning = {
  name: 'planning',
  /** Week engine only. Focus session start/stop is implemented separately. */
  implemented: false,
  commands: planningCommands,
  startFocusSession,
  endFocusSession,
  getFocusSession,
} as const
