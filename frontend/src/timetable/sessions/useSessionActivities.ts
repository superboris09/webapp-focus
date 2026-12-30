import { useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useModules } from '../../modules/useModules'
import { LearningActivityContext } from '../learning-activity/LearningActivityContext'
import { LearningBlockContext } from '../learning-blocks/LearningBlockProvider'
import { StudySessionService } from './service'
import { t } from '../../i18n/translate'

export function useSessionActivities() {
  const provided = useContext(LearningActivityContext)
  const blocks = useContext(LearningBlockContext)
  const store = provided ?? blocks?.activityStore
  if (!store) throw new Error(t('timetable.blocks.needSessionStore'))
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
  const modules = useModules()
  const moduleIds = useRef(modules.modules)
  moduleIds.current = modules.modules
  const service = useMemo(() => new StudySessionService(store, {
    moduleIds: async () => moduleIds.current.map((module) => module.id),
  }), [store])
  return { ...snapshot, store, service }
}
/** One explicit instant per view; refresh at boundaries without requiring a page reload. */
export function useSessionInstant(explicit?: string, granularity: 'second' | 'minute' = 'second') {
  const [now, setNow] = useState(() => new Date().toISOString())
  useEffect(() => {
    if (explicit) return
    const update = () => {
      const next = new Date().toISOString()
      setNow(previous => granularity === 'minute' && previous.slice(0, 16) === next.slice(0, 16) ? previous : next)
    }
    const timer = window.setInterval(update, 1000)
    window.addEventListener('focus', update)
    return () => { window.clearInterval(timer); window.removeEventListener('focus', update) }
  }, [explicit, granularity])
  return explicit ?? now
}
export function browserTimeZone() { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' }
