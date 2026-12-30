import { mayExplicitlyImport, legacyOwner } from '../device/owner'
import { MODULE_STORAGE_KEY } from '../modules/localStorageModuleRepository'
import { parseStoredModule } from '../modules/module.validation'
import type { StudyModule } from '../modules/module.types'
import { PLANNING_STORAGE_KEY } from '../timetable/planning/localStoragePlanningRepository'
import { LEARNING_ACTIVITY_STORAGE_KEY } from '../timetable/learning-activity/LocalStorageLearningActivityRepository'
import { readActivityDocument } from '../timetable/learning-activity/migration'
import { ORGANIZER_STORAGE_KEY } from '../study/organizer.repository'
import { parseOrganizer, type OrganizerDocument } from '../study/organizer'
import { FlashcardsRepository } from '../flashcards/repository'
import { inspectWorkspace } from '../flashcards/workspace'
import { ApiModuleRepository } from '../modules/apiModuleRepository'
import { ApiPlanningRepository } from '../timetable/planning/apiPlanningRepository'
import { normalizePlanningSettings } from '../timetable/planning/validation'
import type { PlanningSettings } from '../timetable/planning/types'
import { learningJson } from './http'
import { AccountLearningActivityRepository } from '../timetable/learning-blocks/accountLearningRepository'
import { AccountOrganizerStore } from '../study/accountOrganizerRepository'
import { AccountFlashcardsRepository } from '../flashcards/accountFlashcardsRepository'
import { resolveLearningSource } from './source'
import { t } from '../i18n/translate'
import type { LearningActivityDocument } from '../timetable/learning-activity/types'

export type LocalLearningCopies = {
  modules: StudyModule[]
  planningRaw: string | null
  activityRaw: string | null
  organizerRaw: string | null
  flashcardCount: number
}

type PreparedImport = {
  modules: StudyModule[]
  planning: PlanningSettings | null
  activity: LearningActivityDocument | null
  organizer: OrganizerDocument | null
  flashcards: { source: string; digest: string } | null
  hasLocal: boolean
}

/** Unlabeled browser copies are legacy and can be imported only by an explicit choice. */
export function readLocalLearningCopies(storage: Pick<Storage, 'getItem'> = localStorage): Omit<LocalLearningCopies, 'flashcardCount'> {
  if (!mayExplicitlyImport(legacyOwner())) {
    return { modules: [], planningRaw: null, activityRaw: null, organizerRaw: null }
  }
  return {
    modules: readModules(storage),
    planningRaw: storage.getItem(PLANNING_STORAGE_KEY),
    activityRaw: storage.getItem(LEARNING_ACTIVITY_STORAGE_KEY),
    organizerRaw: storage.getItem(ORGANIZER_STORAGE_KEY),
  }
}

export async function localFlashcardCount(): Promise<number> {
  try {
    return (await new FlashcardsRepository().list()).length
  } catch {
    return 0
  }
}

export async function accountLearningIsEmpty(): Promise<boolean> {
  const source = await resolveLearningSource()
  if (source.kind !== 'account') return false
  const account = await readAccountLearning(source.userId)
  return accountEmpty(account)
}

export async function canImportLocalLearningCopies(): Promise<boolean> {
  const source = await resolveLearningSource()
  if (source.kind !== 'account') return false
  const local = readLocalLearningCopies()
  const cards = await localFlashcardCount()
  const hasLocal =
    local.modules.length > 0 ||
    local.planningRaw !== null ||
    local.activityRaw !== null ||
    local.organizerRaw !== null ||
    cards > 0
  if (!hasLocal) return false
  try {
    const prepared = await prepareLocalImport()
    return importCompatible(prepared, await readAccountLearning(source.userId))
  } catch {
    return accountLearningIsEmpty()
  }
}

export async function importLocalLearningCopies(): Promise<void> {
  const source = await resolveLearningSource()
  if (source.kind !== 'account') throw new Error(t('timetable.importSignIn'))
  const prepared = await prepareLocalImport()
  const account = await readAccountLearning(source.userId)
  if (!importCompatible(prepared, account)) throw new Error(t('timetable.importAccountHasData'))
  if (prepared.modules.length > 0 && account.modules.length === 0) {
    const modules = new ApiModuleRepository()
    await modules.replace(prepared.modules, await modules.revision())
  }
  if (prepared.planning && account.planning.revision === 0) {
    await new ApiPlanningRepository().save(prepared.planning, 0)
  }
  if (prepared.activity && account.activity.revision === 0) {
    await learningJson('/api/learning-activity', {
      method: 'PUT',
      body: { expectedRevision: 0, document: prepared.activity },
    })
  }
  if (prepared.organizer && account.organizer.revision === 0) {
    const store = new AccountOrganizerStore()
    const current = await store.load()
    await store.save(prepared.organizer, current)
  }
  if (prepared.flashcards && account.flashcardRevision === 0) {
    const accountCards = new AccountFlashcardsRepository(source.userId)
    await accountCards.importWorkspace(prepared.flashcards.source, prepared.flashcards.digest)
  }
  localStorage.removeItem(MODULE_STORAGE_KEY)
  localStorage.removeItem(PLANNING_STORAGE_KEY)
  localStorage.removeItem(LEARNING_ACTIVITY_STORAGE_KEY)
  localStorage.removeItem(ORGANIZER_STORAGE_KEY)
  if (prepared.flashcards) await deleteLocalFlashcards()
}

async function prepareLocalImport(): Promise<PreparedImport> {
  const local = readLocalLearningCopies()
  const planning = local.planningRaw ? readPlanning(local.planningRaw) : null
  const activity = local.activityRaw ? activityForImport(readActivityDocument(local.activityRaw)) : null
  const organizer = local.organizerRaw ? parseOrganizer(JSON.parse(local.organizerRaw)) : null
  const flashcards = await readLocalFlashcards()
  return {
    modules: local.modules,
    planning,
    activity,
    organizer,
    flashcards,
    hasLocal:
      local.modules.length > 0 ||
      planning !== null ||
      activity !== null ||
      organizer !== null ||
      flashcards !== null,
  }
}

async function readAccountLearning(userId: string) {
  const [modules, planning, activity, organizer, flashcards] = await Promise.all([
    new ApiModuleRepository().list(),
    new ApiPlanningRepository().load(),
    new AccountLearningActivityRepository().load(),
    new AccountOrganizerStore().load(),
    learningJson<{ revision: number }>('/api/flashcards/workspace?meta=1'),
  ])
  return {
    modules,
    planning,
    activity,
    organizer,
    flashcardRevision: flashcards.revision,
    flashcardDigest: flashcards.revision === 0 ? null : await accountFlashcardDigest(userId),
  }
}

function accountEmpty(account: Awaited<ReturnType<typeof readAccountLearning>>): boolean {
  return (
    account.modules.length === 0 &&
    account.planning.revision === 0 &&
    account.activity.revision === 0 &&
    account.organizer.revision === 0 &&
    account.flashcardRevision === 0
  )
}

function importCompatible(prepared: PreparedImport, account: Awaited<ReturnType<typeof readAccountLearning>>): boolean {
  if (account.modules.length > 0 && !sameModules(account.modules, prepared.modules)) return false
  if (account.planning.revision > 0 && (!prepared.planning || JSON.stringify(account.planning.settings) !== JSON.stringify(prepared.planning))) {
    return false
  }
  if (account.activity.revision > 0 && (!prepared.activity || !sameActivity(account.activity, prepared.activity))) return false
  if (account.organizer.revision > 0 && (!prepared.organizer || !sameOrganizer(account.organizer, prepared.organizer))) return false
  if (account.flashcardRevision > 0 && (!prepared.flashcards || account.flashcardDigest !== prepared.flashcards.digest)) return false
  return true
}

function sameModules(account: StudyModule[], local: StudyModule[]): boolean {
  if (account.length !== local.length) return false
  const localById = new Map(local.map((module) => [module.id, module]))
  return account.every((module) => {
    const other = localById.get(module.id)
    return (
      other !== undefined &&
      other.name === module.name &&
      other.examDate === module.examDate &&
      other.creditPoints === module.creditPoints &&
      other.examAttempt === module.examAttempt &&
      other.difficulty === module.difficulty
    )
  })
}

function sameActivity(account: LearningActivityDocument, local: LearningActivityDocument): boolean {
  return JSON.stringify({ ...account, revision: 0, updatedAt: null }) === JSON.stringify({ ...local, revision: 0, updatedAt: null })
}

function sameOrganizer(account: OrganizerDocument, local: OrganizerDocument): boolean {
  return JSON.stringify({ ...account, version: 2, revision: 0 }) === JSON.stringify({ ...local, version: 2, revision: 0 })
}

function readPlanning(raw: string): PlanningSettings {
  const parsed = JSON.parse(raw) as { settings?: unknown }
  return normalizePlanningSettings(parsed.settings)
}

async function readLocalFlashcards(): Promise<{ source: string; digest: string } | null> {
  const localCards = new FlashcardsRepository()
  if ((await localCards.list()).length === 0) return null
  const source = await localCards.exportWorkspace()
  const checked = await inspectWorkspace(source)
  return { source, digest: checked.digest }
}

async function accountFlashcardDigest(userId: string): Promise<string | null> {
  const source = await new AccountFlashcardsRepository(userId).exportWorkspace()
  return (await inspectWorkspace(source)).digest
}

function activityForImport(document: LearningActivityDocument): LearningActivityDocument | null {
  if (document.revision >= 1 && document.updatedAt) return document
  const empty =
    document.blocks.length === 0 &&
    document.archivedBlocks.length === 0 &&
    document.acceptedPlans.length === 0 &&
    document.sessions.length === 0
  if (empty) return null
  return { ...document, version: 3, revision: 1, updatedAt: new Date().toISOString() }
}

function readModules(storage: Pick<Storage, 'getItem'>): StudyModule[] {
  const raw = storage.getItem(MODULE_STORAGE_KEY)
  if (raw === null) return []
  const data = JSON.parse(raw) as { version?: unknown; modules?: unknown }
  if (data.version !== 1 || !Array.isArray(data.modules)) return []
  return data.modules.map((row) => parseStoredModule(row))
}

function deleteLocalFlashcards(): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase('focus-flashcards-v1')
    request.onsuccess = () => resolve()
    request.onerror = () => reject(request.error ?? new Error('flashcards'))
    request.onblocked = () => resolve()
  })
}
