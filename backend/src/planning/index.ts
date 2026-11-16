/**
 * Planning.
 *
 * This module owns week commands and focus-session commands.
 * ProposeWeek, AcceptWeek, and RebalanceWeek are not implemented.
 * StartFocusSession, EndFocusSession, and history go through a focus-session
 * repository. The process default is SQLite. A session started for a signed-in
 * student stores that student's id. Anonymous sessions stay unattached.
 * Each session is work or pause. Stopping one that is already stopped returns it.
 * A client may mint the id and a capability before create, so a stop that
 * wins the race is remembered in the repository until it expires.
 */

import { createFocusSessions, type CancellationLimits } from './focus-session'
import type { FocusSessionRepository } from './repository'

export {
  FocusSessionError,
  MAX_DURATION_SECONDS,
  MIN_DURATION_SECONDS,
  createFocusSessions,
  defaultCancellationLimits,
  isFocusSessionMode,
  mintFocusCredentials,
} from './focus-session'

export type {
  CancellationLimits,
  FocusSessionContext,
  FocusSessionErrorCode,
  FocusSessionHistoryItem,
  FocusSessionMode,
  FocusSessionRange,
  FocusSessionSnapshot,
  FocusSessionStatus,
  FocusSessionStore,
  RunningFocusSession,
  StoppedFocusSession,
} from './focus-session'

export { MemoryFocusSessionRepository } from './memory-repository'
export type { FocusSessionRepository, FocusSessionRow } from './repository'

export const planningCommands = [
  'ProposeWeek',
  'AcceptWeek',
  'StartFocusSession',
  'EndFocusSession',
  'RebalanceWeek',
] as const

export function createPlanning(repo: FocusSessionRepository, options?: { limits?: Partial<CancellationLimits> }) {
  const store = createFocusSessions(repo, options)
  return {
    name: 'planning' as const,
    /** Week engine only. Focus session start/stop is implemented separately. */
    implemented: false as const,
    commands: planningCommands,
    startFocusSession: store.startFocusSession,
    endFocusSession: store.endFocusSession,
    getFocusSession: store.getFocusSession,
    listFocusSessions: store.listFocusSessions,
  }
}
