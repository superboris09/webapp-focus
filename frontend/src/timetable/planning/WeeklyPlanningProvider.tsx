import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useModules } from '../../modules/useModules'
import { SESSION_CHANGED_EVENT } from '../../identity/guestSession'
import { openPlanningRepository } from '../../learning-sync/openStores'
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
  const moduleExists = (id: string) => {
    const current = currentModules.current
    if (!current.hasLoaded || current.error || current.isLoading) throw new Error(t('timetable.planning.loadModules'))
    return current.modules.some(module => module.id === id)
  }
  const [store, setStore] = useState(() => new PlanningStore(new PlanningService(
    repository ?? new LocalStoragePlanningRepository(), moduleExists,
  )))
  const [ready, setReady] = useState(repository !== undefined)
  useEffect(() => {
    if (!ready) return
    void store.ensureLoaded().catch(() => undefined)
  }, [store, ready])
  useEffect(() => {
    if (repository) return
    let active = true
    const bind = () => {
      setReady(false)
      void openPlanningRepository().then((next) => {
        if (!active) return
        setStore(new PlanningStore(new PlanningService(next, moduleExists)))
        setReady(true)
      }).catch(() => {
        if (active) setReady(true)
      })
    }
    bind()
    window.addEventListener(SESSION_CHANGED_EVENT, bind)
    return () => {
      active = false
      window.removeEventListener(SESSION_CHANGED_EVENT, bind)
    }
  }, [repository])
  return <PlanningContext.Provider value={store}>{children}</PlanningContext.Provider>
}

export function usePlanningSettings() {
  const store = useContext(PlanningContext)
  if (!store) throw new Error(t('timetable.planning.needPlanningProvider'))
  return { ...useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot), store }
}
