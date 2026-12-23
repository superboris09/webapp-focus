import type { PlanningRepository } from './repository.ts'
import { PlanningRevisionConflictError } from './repository.ts'
import type { PlanningDocument, PlanningSettings } from './types.ts'
import { normalizePlanningSettings, PlanningValidationError } from './validation.ts'
import { t } from '../../i18n/translate'

function moduleReferences(settings: PlanningSettings): Set<string> {
  return new Set([...settings.moduleDemands.map(demand => demand.moduleId),
    ...settings.commitments.flatMap(commitment => commitment.moduleId === null ? [] : [commitment.moduleId])])
}

export class PlanningService {
  private readonly repository: PlanningRepository
  private readonly moduleExists: (moduleId: string) => boolean | Promise<boolean>
  constructor(
    repository: PlanningRepository,
    moduleExists: (moduleId: string) => boolean | Promise<boolean>,
  ) {
    this.repository = repository
    this.moduleExists = moduleExists
  }

  load(): Promise<PlanningDocument> { return this.repository.load() }

  async save(input: unknown, expectedRevision: number): Promise<PlanningDocument> {
    const settings = normalizePlanningSettings(input)
    const current = await this.repository.load()
    if (current.revision !== expectedRevision) throw new PlanningRevisionConflictError()
    // Preserve orphaned references after module deletion, just as existing learning blocks do.
    // Each entity must already carry that reference; an orphan cannot be assigned to another entity.
    const previousDemands = new Set(current.settings.moduleDemands.map(demand => demand.moduleId))
    const previousCommitments = new Map(current.settings.commitments.map(commitment => [commitment.id, commitment.moduleId]))
    const newReferences = moduleReferences({ ...settings,
      moduleDemands: settings.moduleDemands.filter(demand => !previousDemands.has(demand.moduleId)),
      commitments: settings.commitments.filter(commitment => previousCommitments.get(commitment.id) !== commitment.moduleId),
    })
    for (const moduleId of newReferences) {
      if (!await this.moduleExists(moduleId)) throw new PlanningValidationError('moduleId', t('timetable.blocks.moduleGone'))
    }
    return this.repository.save(settings, expectedRevision)
  }
}
