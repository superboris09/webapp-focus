import { ApiModuleRepository } from '../../modules/apiModuleRepository'
import { rememberAcceptanceGuards } from '../../learning-sync/source'
import { resolveLearningSource } from '../../learning-sync/source'
import { ApiPlanningRepository } from './apiPlanningRepository'
import { LocalAcceptanceDataReader, type AcceptanceData, type AcceptanceDataReader } from './acceptance'
import { AccountLearningActivityRepository } from '../learning-blocks/accountLearningRepository'

export class AccountAcceptanceDataReader implements AcceptanceDataReader {
  async read(): Promise<AcceptanceData> {
    const modulesRepo = new ApiModuleRepository()
    const planningRepo = new ApiPlanningRepository()
    const activityRepo = new AccountLearningActivityRepository()
    const [moduleRevision, modules, planning, activity] = await Promise.all([
      modulesRepo.revision(),
      modulesRepo.list(),
      planningRepo.load(),
      activityRepo.load(),
    ])
    rememberAcceptanceGuards({ moduleRevision, planningRevision: planning.revision })
    return {
      modules,
      blocks: activity.blocks,
      planning,
      activityRevision: activity.revision,
      activity,
      sessions: activity.sessions,
      assertUnchanged: () => undefined,
    }
  }
}

export async function currentAcceptanceReader(): Promise<AcceptanceDataReader> {
  const source = await resolveLearningSource()
  return source.kind === 'account' ? new AccountAcceptanceDataReader() : new LocalAcceptanceDataReader()
}
