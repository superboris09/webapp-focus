import { MODULE_STORAGE_KEY } from '../../modules/localStorageModuleRepository'
import { parseStoredModule } from '../../modules/module.validation'
import type { StudyModule as TimetableModule } from '../../modules/module.types'
import { LEARNING_ACTIVITY_STORAGE_KEY } from '../../timetable/learning-activity/LocalStorageLearningActivityRepository'
import { readActivityDocument } from '../../timetable/learning-activity/migration'
import { emptyActivityDocument, type LearningActivityDocument } from '../../timetable/learning-activity/types'

export type TimetableFacts = {
  modules: TimetableModule[]
  activity: LearningActivityDocument
}

const EMPTY: TimetableFacts = { modules: [], activity: emptyActivityDocument() }

/** Signed-in accounts read the server copy. Signed-out use reads this browser. */
export async function loadTimetableFacts(): Promise<TimetableFacts> {
  const { resolveLearningSource } = await import('../../learning-sync/source')
  const source = await resolveLearningSource()
  if (source.kind !== 'account') return readTimetableFacts()
  try {
    const { ApiModuleRepository } = await import('../../modules/apiModuleRepository')
    const { AccountLearningActivityRepository } = await import('../../timetable/learning-blocks/accountLearningRepository')
    const [modules, activity] = await Promise.all([
      new ApiModuleRepository().list(),
      new AccountLearningActivityRepository().load(),
    ])
    return { modules, activity }
  } catch {
    return EMPTY
  }
}

/** Reads this browser's timetable. Corrupt or missing data becomes an empty timetable. */
export function readTimetableFacts(storage: Pick<Storage, 'getItem'> | null = defaultStorage()): TimetableFacts {
  if (!storage) return EMPTY
  return {
    modules: readModules(storage),
    activity: readActivity(storage),
  }
}

function defaultStorage(): Pick<Storage, 'getItem'> | null {
  try {
    return globalThis.localStorage
  } catch {
    return null
  }
}

function readModules(storage: Pick<Storage, 'getItem'>): TimetableModule[] {
  try {
    const raw = storage.getItem(MODULE_STORAGE_KEY)
    if (raw === null) return []
    const data: unknown = JSON.parse(raw)
    if (!isRecord(data) || data.version !== 1 || !Array.isArray(data.modules)) return []
    const modules: TimetableModule[] = []
    for (const row of data.modules) {
      try {
        modules.push(parseStoredModule(row))
      } catch {
        // A broken module is left out. The rest of the timetable still counts.
      }
    }
    return modules
  } catch {
    return []
  }
}

function readActivity(storage: Pick<Storage, 'getItem'>): LearningActivityDocument {
  try {
    return readActivityDocument(storage.getItem(LEARNING_ACTIVITY_STORAGE_KEY))
  } catch {
    return emptyActivityDocument()
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
