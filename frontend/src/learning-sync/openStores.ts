import { ApiModuleRepository } from '../modules/apiModuleRepository'
import { LocalStorageModuleRepository } from '../modules/localStorageModuleRepository'
import type { ModuleRepository } from '../modules/module.repository'
import { ApiPlanningRepository } from '../timetable/planning/apiPlanningRepository'
import { LocalStoragePlanningRepository } from '../timetable/planning/localStoragePlanningRepository'
import type { PlanningRepository } from '../timetable/planning/repository'
import { AccountLearningBlockRepository } from '../timetable/learning-blocks/accountLearningRepository'
import { LocalStorageLearningBlockRepository, type LearningBlockRepository } from '../timetable/learning-blocks/repository'
import { AccountOrganizerStore, LocalOrganizerStore, type OrganizerStore } from '../study/accountOrganizerRepository'
import { AccountFlashcardsRepository } from '../flashcards/accountFlashcardsRepository'
import { FlashcardsRepository } from '../flashcards/repository'
import { resolveLearningSource } from './source'

export async function openModuleRepository(): Promise<ModuleRepository> {
  const source = await resolveLearningSource()
  return source.kind === 'account' ? new ApiModuleRepository() : new LocalStorageModuleRepository()
}

export async function openPlanningRepository(): Promise<PlanningRepository> {
  const source = await resolveLearningSource()
  return source.kind === 'account' ? new ApiPlanningRepository() : new LocalStoragePlanningRepository()
}

export async function openLearningBlockRepository(): Promise<LearningBlockRepository> {
  const source = await resolveLearningSource()
  return source.kind === 'account' ? new AccountLearningBlockRepository() : new LocalStorageLearningBlockRepository()
}

export async function openOrganizerStore(): Promise<OrganizerStore> {
  const source = await resolveLearningSource()
  return source.kind === 'account' ? new AccountOrganizerStore() : new LocalOrganizerStore()
}

export async function openFlashcardsRepository(): Promise<FlashcardsRepository> {
  const source = await resolveLearningSource()
  return source.kind === 'account' ? new AccountFlashcardsRepository(source.userId) : new FlashcardsRepository()
}
