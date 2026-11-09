import { useContext, useSyncExternalStore } from 'react'
import { ModuleContext } from './ModuleProvider.tsx'

export function useModules() {
  const store = useContext(ModuleContext)
  if (!store) throw new Error('useModules muss innerhalb eines ModuleProvider verwendet werden.')
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
  return { ...snapshot, reload: store.reload, create: store.create, update: store.update, remove: store.remove }
}
