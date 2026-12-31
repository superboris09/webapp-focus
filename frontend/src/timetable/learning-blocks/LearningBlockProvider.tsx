import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useModules } from '../../modules/useModules'
import { SESSION_CHANGED_EVENT } from '../../identity/guestSession'
import { openLearningBlockRepository } from '../../learning-sync/openStores'
import { LocalStorageLearningBlockRepository, type LearningBlockRepository } from './repository'
import { LearningBlockService } from './service'
import { LearningBlockStore } from './store'
import { LearningActivityContext } from '../learning-activity/LearningActivityContext'
import { t } from '../../i18n/translate'
import { useI18n } from '../../i18n'

export const LearningBlockContext = createContext<LearningBlockStore | null>(null)

export function LearningBlockProvider({ children, repository }: { children: ReactNode; repository?: LearningBlockRepository }) {
  useI18n()
  const { modules } = useModules()
  const modulesRef = useRef(modules)
  modulesRef.current = modules
  const moduleExists = (id: string) => modulesRef.current.some(module => module.id === id)
  const [store, setStore] = useState(() => new LearningBlockStore(new LearningBlockService(
    repository ?? new LocalStorageLearningBlockRepository(), moduleExists,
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
      void openLearningBlockRepository().then((next) => {
        if (!active) return
        setStore(new LearningBlockStore(new LearningBlockService(next, moduleExists)))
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
  return <LearningActivityContext.Provider value={store.activityStore ?? null}>
    <LearningBlockContext.Provider value={store}>{children}</LearningBlockContext.Provider>
  </LearningActivityContext.Provider>
}

export function useLearningBlocks() {
  const store = useContext(LearningBlockContext)
  if (!store) throw new Error(t('timetable.blocks.needProvider'))
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
  return { ...snapshot, reload: store.reload, create: store.create, update: store.update, remove: store.remove, acceptPlan: store.acceptPlan }
}
