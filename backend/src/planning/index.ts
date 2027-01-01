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
 * Viewer heartbeats and the study-week chart are also planned here. The grey
 * chart line is last week's viewer time, not a copy of focus sessions.
 */

import type { IncomingMessage, ServerResponse } from 'node:http'

import { createFocusSessions, listOwnedFocusHistory, type CancellationLimits } from './focus-session.js'
import type { FocusSessionRepository } from './repository.js'
import { handleStudyRequest, type SendJson } from './study-http.js'
import { MemoryStudyTimeRepository, type StudyTimeRepository } from './study-time.js'

export {
  FocusSessionError,
  MAX_DURATION_SECONDS,
  MIN_DURATION_SECONDS,
  createFocusSessions,
  defaultCancellationLimits,
  isFocusSessionMode,
  listOwnedFocusHistory,
  mintFocusCredentials,
} from './focus-session.js'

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
} from './focus-session.js'

export { MemoryFocusSessionRepository } from './memory-repository.js'
export type { FocusSessionRepository, FocusSessionRow } from './repository.js'
export { MemoryStudyTimeRepository } from './study-time.js'

export const planningCommands = [
  'ProposeWeek',
  'AcceptWeek',
  'StartFocusSession',
  'EndFocusSession',
  'RebalanceWeek',
] as const

export function createPlanning(
  repo: FocusSessionRepository,
  studyTime: StudyTimeRepository = new MemoryStudyTimeRepository(),
  options?: { limits?: Partial<CancellationLimits> },
) {
  const store = createFocusSessions(repo, options)
  return {
    name: 'planning' as const,
    /** Week engine only. Focus session start/stop is implemented separately. */
    implemented: false as const,
    commands: planningCommands,
    startFocusSession: store.startFocusSession,
    endFocusSession: store.endFocusSession,
    continueFocusSession: store.continueFocusSession,
    getFocusSession: store.getFocusSession,
    listFocusSessions: store.listFocusSessions,
    listOwnedFocusHistory(studentId: string) {
      return listOwnedFocusHistory(repo, studentId)
    },
    listStudyTime(studentId: string) {
      return studyTime.list(studentId)
    },
    handleStudyRequest(
      req: IncomingMessage,
      res: ServerResponse,
      studentId: string,
      ownsDocument: (documentId: string) => Promise<boolean>,
      sendJson: SendJson,
    ) {
      return handleStudyRequest(req, res, studentId, ownsDocument, sendJson, {
        studyTime,
      })
    },
  }
}
