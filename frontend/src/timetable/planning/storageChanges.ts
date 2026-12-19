import { MODULE_STORAGE_KEY } from '../../modules/localStorageModuleRepository'
import { LEARNING_BLOCK_STORAGE_KEY } from '../learning-blocks/repository'
import { PLANNING_STORAGE_KEY } from './localStoragePlanningRepository'
import type { PlanningSources } from './preview'

export function relevantPlanningStorageKey(key: string | null): boolean {
  return key === null || [MODULE_STORAGE_KEY, LEARNING_BLOCK_STORAGE_KEY, PLANNING_STORAGE_KEY].includes(key)
}
export function watchPlanningStorage(target: EventTarget, invalidate: (key: string | null) => void): () => void {
  const listener = (event: Event) => {
    const key = (event as StorageEvent).key
    if (relevantPlanningStorageKey(key)) invalidate(key)
  }
  target.addEventListener('storage', listener)
  return () => target.removeEventListener('storage', listener)
}
/** Reading adapters only; also handles localStorage.clear() events from another tab. */
export async function reloadPlanningSources(sources: PlanningSources): Promise<void> {
  const results = await Promise.allSettled([sources.modules.reload(), sources.blocks.reload(), sources.planning.reload()])
  const failed = results.find(result => result.status === 'rejected')
  if (failed?.status === 'rejected') throw failed.reason
}
