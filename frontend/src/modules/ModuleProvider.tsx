import { createContext, useEffect, useState, type ReactNode } from 'react'
import { LocalStorageModuleRepository } from './localStorageModuleRepository.ts'
import type { ModuleRepository } from './module.repository.ts'
import { ModuleService } from './module.service.ts'
import { ModuleStore } from './module.store.ts'

export const ModuleContext = createContext<ModuleStore | null>(null)

/** Der Adapter wird einmal pro Provider festgelegt; keine globale Singleton-Instanz. */
export function ModuleProvider({ children, repository }: { children: ReactNode; repository?: ModuleRepository }) {
  const [store] = useState(() => new ModuleStore(new ModuleService(repository ?? new LocalStorageModuleRepository())))

  useEffect(() => {
    // Der Store hält den Fehler bereit. Kein unbehandeltes Promise beim initialen Laden.
    void store.ensureLoaded().catch(() => undefined)
  }, [store])

  return <ModuleContext.Provider value={store}>{children}</ModuleContext.Provider>
}
