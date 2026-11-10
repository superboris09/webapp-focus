/**
 * Planning.
 *
 * This module owns week commands and focus-session commands.
 * ProposeWeek, AcceptWeek, and RebalanceWeek are not implemented.
 * StartFocusSession, EndFocusSession, and history are a JSON file in this
 * process. A restart reloads those rows. A session started for a signed-in
 * student stores that student's id. Anonymous sessions stay unattached.
 * Each session is work or pause. Stopping one that is already stopped returns it.
 */

import {
  endFocusSession,
  getFocusSession,
  listFocusSessions,
  startFocusSession,
} from './focus-session.js'

export {
  FOCUS_SESSION_FILE,
  FocusSessionError,
  MAX_DURATION_SECONDS,
  MIN_DURATION_SECONDS,
  endFocusSession,
  getFocusSession,
  isFocusSessionMode,
  listFocusSessions,
  openFocusSessionStore,
  startFocusSession,
} from './focus-session.js'

export type {
  FocusSessionErrorCode,
  FocusSessionHistoryItem,
  FocusSessionMode,
  FocusSessionRange,
  FocusSessionSnapshot,
  FocusSessionStatus,
  FocusSessionStore,
  RunningFocusSession,
  StoppedFocusSession,
} from './focus-session.js'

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
  listFocusSessions,
} as const
