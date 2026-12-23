import type { PlanningDocument, PlanningSettings } from './types.ts'
import { t } from '../../i18n/translate'

/** A complete settings snapshot is saved atomically; future API adapters can use ETags/revisions. */
export interface PlanningRepository {
  load(): Promise<PlanningDocument>
  save(settings: PlanningSettings, expectedRevision: number): Promise<PlanningDocument>
}

export class PlanningRevisionConflictError extends Error {
  constructor() {
    super(t('timetable.planning.revisionConflict'))
    this.name = 'PlanningRevisionConflictError'
  }
}

export class PlanningStorageError extends Error {
  constructor(message: string, cause: unknown) {
    super(message, { cause })
    this.name = 'PlanningStorageError'
  }
}
