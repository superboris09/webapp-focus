import { useContext, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { LearningActivityContext } from '../learning-activity/LearningActivityContext'
import { LearningBlockContext } from '../learning-blocks/LearningBlockProvider'
import { StudySessionService } from './service'

export function useSessionActivities() {
  const provided = useContext(LearningActivityContext)
  const blocks = useContext(LearningBlockContext)
  const store = provided ?? blocks?.activityStore
  if (!store) throw new Error('Sessions benötigen den gemeinsamen Lernaktivitätsstore.')
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
  const service = useMemo(() => new StudySessionService(store), [store])
  return { ...snapshot, store, service }
}
/** One explicit instant per view; refresh at boundaries without requiring a page reload. */
export function useSessionInstant(explicit?: string) {
  const [now, setNow] = useState(() => new Date().toISOString())
  useEffect(() => {
    if (explicit) return
    const update = () => setNow(new Date().toISOString())
    const timer = window.setInterval(update, 1000)
    window.addEventListener('focus', update)
    return () => { window.clearInterval(timer); window.removeEventListener('focus', update) }
  }, [explicit])
  return explicit ?? now
}
export function browserTimeZone() { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' }
