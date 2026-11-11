import type { PlanningDocument, PlanningSettings } from './types.ts'

/** A complete settings snapshot is saved atomically; future API adapters can use ETags/revisions. */
export interface PlanningRepository {
  load(): Promise<PlanningDocument>
  save(settings: PlanningSettings, expectedRevision: number): Promise<PlanningDocument>
}

export class PlanningRevisionConflictError extends Error {
  constructor() {
    super('Die Planungsgrundlagen wurden zwischenzeitlich geändert. Bitte neu laden und die Änderungen erneut prüfen.')
    this.name = 'PlanningRevisionConflictError'
  }
}

export class PlanningStorageError extends Error {
  constructor(message: string, cause: unknown) {
    super(message, { cause })
    this.name = 'PlanningStorageError'
  }
}
