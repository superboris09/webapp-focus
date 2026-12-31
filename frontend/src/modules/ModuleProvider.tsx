import { createContext, useEffect, useState, type ReactNode } from 'react'
import { SESSION_CHANGED_EVENT } from '../identity/guestSession'
import { openModuleRepository } from '../learning-sync/openStores'
import { LocalStorageModuleRepository } from './localStorageModuleRepository.ts'
import type { ModuleRepository } from './module.repository.ts'
import { ModuleService } from './module.service.ts'
import { ModuleStore } from './module.store.ts'

export const ModuleContext = createContext<ModuleStore | null>(null)

/** Signed-in accounts load subjects from the server. Signed-out use stays in this browser. */
export function ModuleProvider({ children, repository }: { children: ReactNode; repository?: ModuleRepository }) {
  const [store, setStore] = useState(() => new ModuleStore(new ModuleService(repository ?? new LocalStorageModuleRepository())))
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
      void openModuleRepository().then((next) => {
        if (!active) return
        setStore(new ModuleStore(new ModuleService(next)))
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

  return <ModuleContext.Provider value={store}>{children}</ModuleContext.Provider>
}
