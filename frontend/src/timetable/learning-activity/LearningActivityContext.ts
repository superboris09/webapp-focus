import { createContext, useContext, useSyncExternalStore } from 'react'
import type { LearningActivityStore } from './store'
import { t } from '../../i18n/translate'

export const LearningActivityContext = createContext<LearningActivityStore | null>(null)
export function useLearningActivities() {
  const store = useContext(LearningActivityContext)
  if (!store) throw new Error(t('timetable.blocks.needActivityProvider'))
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
  return { ...snapshot, store, reload: store.reload }
}
