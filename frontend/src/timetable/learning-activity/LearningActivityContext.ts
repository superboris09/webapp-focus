import { createContext, useContext, useSyncExternalStore } from 'react'
import type { LearningActivityStore } from './store'

export const LearningActivityContext = createContext<LearningActivityStore | null>(null)
export function useLearningActivities() {
  const store = useContext(LearningActivityContext)
  if (!store) throw new Error('Lernaktivitäten benötigen einen gemeinsamen LearningBlockProvider.')
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
  return { ...snapshot, store, reload: store.reload }
}
