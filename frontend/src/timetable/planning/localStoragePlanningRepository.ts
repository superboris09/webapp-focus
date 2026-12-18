import { isRecord, isTimestamp } from '../../modules/module.validation.ts'
import { PlanningRevisionConflictError, PlanningStorageError, type PlanningRepository } from './repository.ts'
import { emptyPlanningSettings, type PlanningDocument, type PlanningSettings } from './types.ts'
import { normalizePlanningSettings } from './validation.ts'

export const PLANNING_STORAGE_KEY = 'focus.demo.planningSettings'
export const PLANNING_STORAGE_VERSION = 1
type Options = {
  storage?: Pick<Storage, 'getItem' | 'setItem'>
  now?: () => string
}

/** No cache: every write first validates fresh stored data. localStorage has no cross-tab CAS transaction. */
export class LocalStoragePlanningRepository implements PlanningRepository {
  private readonly options: Options
  constructor(options: Options = {}) { this.options = options }

  private storage() { return this.options.storage ?? globalThis.localStorage }

  private read(): PlanningDocument {
    try {
      const raw = this.storage().getItem(PLANNING_STORAGE_KEY)
      if (raw === null) return { revision: 0, updatedAt: null, settings: emptyPlanningSettings() }
      const data: unknown = JSON.parse(raw)
      if (!isRecord(data) || data.version !== PLANNING_STORAGE_VERSION || !Number.isSafeInteger(data.revision)
        || (data.revision as number) < 1 || !isTimestamp(data.updatedAt)) throw new Error('Unbekanntes Speicherformat oder ungültige Metadaten.')
      return { revision: data.revision as number, updatedAt: data.updatedAt, settings: normalizePlanningSettings(data.settings) }
    } catch (cause) {
      throw new PlanningStorageError('Planungsgrundlagen konnten nicht gelesen werden. Vorhandene Daten werden nicht überschrieben.', cause)
    }
  }

  async load(): Promise<PlanningDocument> { return this.read() }

  async save(settings: PlanningSettings, expectedRevision: number): Promise<PlanningDocument> {
    const normalized = normalizePlanningSettings(settings)
    const current = this.read()
    if (!Number.isSafeInteger(expectedRevision) || expectedRevision !== current.revision) throw new PlanningRevisionConflictError()
    if (current.revision === Number.MAX_SAFE_INTEGER) throw new PlanningStorageError('Die maximale Speicherrevision wurde erreicht.', null)
    const timestamp = (this.options.now ?? (() => new Date().toISOString()))()
    if (!isTimestamp(timestamp)) throw new PlanningStorageError('Ungültiger Speicherzeitstempel.', null)
    const document: PlanningDocument = {
      revision: current.revision + 1,
      updatedAt: current.updatedAt && current.updatedAt > timestamp ? current.updatedAt : timestamp,
      settings: normalized,
    }
    try {
      this.storage().setItem(PLANNING_STORAGE_KEY, JSON.stringify({ version: PLANNING_STORAGE_VERSION, ...document }))
    } catch (cause) {
      throw new PlanningStorageError('Planungsgrundlagen konnten nicht gespeichert werden. Bitte erneut versuchen.', cause)
    }
    return document
  }
}
