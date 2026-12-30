import { learningJson, LearningSyncError } from '../../learning-sync/http'
import { PlanningRevisionConflictError, PlanningStorageError, type PlanningRepository } from './repository'
import { emptyPlanningSettings, type PlanningDocument, type PlanningSettings } from './types'
import { normalizePlanningSettings } from './validation'

type PlanningView = { revision: number; updatedAt: string | null; settings: unknown }

export class ApiPlanningRepository implements PlanningRepository {
  async load(): Promise<PlanningDocument> {
    try {
      const body = await learningJson<PlanningView>('/api/planning-settings')
      if (body.revision === 0) return { revision: 0, updatedAt: null, settings: emptyPlanningSettings() }
      return { revision: body.revision, updatedAt: body.updatedAt, settings: normalizePlanningSettings(body.settings) }
    } catch (cause) {
      throw new PlanningStorageError('Planning settings could not be read from the account.', cause)
    }
  }

  async save(settings: PlanningSettings, expectedRevision: number): Promise<PlanningDocument> {
    const normalized = normalizePlanningSettings(settings)
    try {
      const body = await learningJson<PlanningView>('/api/planning-settings', {
        method: 'PUT',
        body: { expectedRevision, settings: normalized },
      })
      return { revision: body.revision, updatedAt: body.updatedAt, settings: normalizePlanningSettings(body.settings) }
    } catch (cause) {
      if (cause instanceof LearningSyncError && cause.status === 409) throw new PlanningRevisionConflictError()
      throw new PlanningStorageError('Planning settings could not be saved to the account.', cause)
    }
  }
}
