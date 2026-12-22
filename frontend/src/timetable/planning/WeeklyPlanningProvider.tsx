import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useModules } from '../../modules/useModules'
import { LocalStoragePlanningRepository } from './localStoragePlanningRepository'
import type { PlanningRepository } from './repository'
import { PlanningService } from './service'
import { PlanningStore } from './store'
import { t } from '../../i18n/translate'
import { useI18n } from '../../i18n'

export const PlanningContext = createContext<PlanningStore | null>(null)

export function WeeklyPlanningProvider({ children, repository }: { children: ReactNode; repository?: PlanningRepository }) {
  useI18n()
  const modules = useModules()
  const currentModules = useRef(modules)
  currentModules.current = modules
  const [store] = useState(() => new PlanningStore(new PlanningService(
    repository ?? new LocalStoragePlanningRepository(), id => {
      const current = currentModules.current
      if (!current.hasLoaded || current.error || current.isLoading) throw new Error(t('timetable.planning.loadModules'))
      return current.modules.some(module => module.id === id)
    },
  )))
  useEffect(() => { void store.ensureLoaded().catch(() => undefined) }, [store])
  return <PlanningContext.Provider value={store}>{children}</PlanningContext.Provider>
}

export function usePlanningSettings() {
  const store = useContext(PlanningContext)
  if (!store) throw new Error(t('timetable.planning.needPlanningProvider'))
  return { ...useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot), store }
}
