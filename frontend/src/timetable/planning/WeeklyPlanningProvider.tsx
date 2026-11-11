import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useModules } from '../../modules/useModules'
import { LocalStoragePlanningRepository } from './localStoragePlanningRepository'
import type { PlanningRepository } from './repository'
import { PlanningService } from './service'
import { PlanningStore } from './store'

export const PlanningContext = createContext<PlanningStore | null>(null)

export function WeeklyPlanningProvider({ children, repository }: { children: ReactNode; repository?: PlanningRepository }) {
  const modules = useModules()
  const currentModules = useRef(modules)
  currentModules.current = modules
  const [store] = useState(() => new PlanningStore(new PlanningService(
    repository ?? new LocalStoragePlanningRepository(), id => {
      const current = currentModules.current
      if (!current.hasLoaded || current.error || current.isLoading) throw new Error('Bitte zuerst die Module erfolgreich laden.')
      return current.modules.some(module => module.id === id)
    },
  )))
  useEffect(() => { void store.ensureLoaded().catch(() => undefined) }, [store])
  return <PlanningContext.Provider value={store}>{children}</PlanningContext.Provider>
}

export function usePlanningSettings() {
  const store = useContext(PlanningContext)
  if (!store) throw new Error('Planungseinstellungen benötigen einen WeeklyPlanningProvider.')
  return { ...useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot), store }
}
