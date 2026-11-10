import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useModules } from '../../modules/useModules'
import { LocalStorageLearningBlockRepository } from './repository'
import { LearningBlockService } from './service'
import { LearningBlockStore } from './store'

export const LearningBlockContext = createContext<LearningBlockStore | null>(null)

export function LearningBlockProvider({ children }: { children: ReactNode }) {
  const { modules } = useModules()
  const modulesRef = useRef(modules)
  modulesRef.current = modules
  const [store] = useState(() => new LearningBlockStore(new LearningBlockService(
    new LocalStorageLearningBlockRepository(), id => modulesRef.current.some(module => module.id === id),
  )))
  useEffect(() => { void store.ensureLoaded().catch(() => undefined) }, [store])
  return <LearningBlockContext.Provider value={store}>{children}</LearningBlockContext.Provider>
}

export function useLearningBlocks() {
  const store = useContext(LearningBlockContext)
  if (!store) throw new Error('Lernblöcke benötigen einen LearningBlockProvider.')
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
  return { ...snapshot, reload: store.reload, create: store.create, update: store.update, remove: store.remove }
}
