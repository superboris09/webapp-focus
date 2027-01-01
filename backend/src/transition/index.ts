/**
 * Transition warnings.
 *
 * Preferences for a quiet heads-up before a focus session or break ends.
 * One row per student lives in `transition_warning_settings`.
 * A guest never reaches this module.
 */

import type { IncomingMessage, ServerResponse } from 'node:http'

import { handleTransitionRequest, type SendJson } from './http.js'
import type { TransitionRepository } from './repository.js'
import { createTransitionSettingsService } from './service.js'

export function createTransitionWarnings(repository: TransitionRepository) {
  const service = createTransitionSettingsService(repository)
  return {
    name: 'transition-warnings' as const,
    implemented: true as const,
    read(studentId: string) {
      return service.read(studentId)
    },
    handleRequest(req: IncomingMessage, res: ServerResponse, studentId: string, sendJson: SendJson) {
      return handleTransitionRequest(req, res, studentId, service, sendJson)
    },
  }
}

export { createTransitionSettingsService, TransitionSettingsError } from './service.js'
export type { TransitionSettingsService, TransitionSettingsView } from './service.js'
export type { TransitionRepository, TransitionSettingsRow } from './repository.js'
