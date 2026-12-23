import { useEffect, useMemo, useState } from 'react'
import { FlashcardsRepository } from './repository'
import { planningDecks } from './integration'
import { useI18n } from '../i18n'

export function useFlashcardPlanning() {
  const { t, language } = useI18n()
  const [repository] = useState(() => new FlashcardsRepository())
  const [snapshot, setSnapshot] = useState<Awaited<ReturnType<FlashcardsRepository['readPlanningSnapshot']>>>({ states: [], links: [] })
  const [now, setNow] = useState(Date.now), [loaded, setLoaded] = useState(false), [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    let active = true, pending = false
    async function refresh() {
      if (pending) return
      pending = true
      try {
        const next = await repository.readPlanningSnapshot()
        if (active) { setSnapshot(next); setNow(Date.now()); setLoaded(true); setError('') }
      } catch { if (active) { setError(t('flashcards.planning.loadFailed')); setLoaded(true) } }
      finally { pending = false }
    }
    void refresh()
    // Poll also picks up changes in other tabs and crosses day boundaries without a write.
    const timer = window.setInterval(() => { void refresh() }, 15000)
    const update = () => { void refresh() }
    window.addEventListener('focus', update)
    document.addEventListener('visibilitychange', update)
    return () => { active = false; clearInterval(timer); window.removeEventListener('focus', update); document.removeEventListener('visibilitychange', update) }
  }, [repository, retry, t, language])
  const decks = useMemo(() => {
    try { return { rows: planningDecks(snapshot, now), error: '' } }
    catch { return { rows: [], error: t('flashcards.planning.incomplete') } }
  }, [snapshot, now, t, language])
  return { decks: decks.rows, loaded, error: error || decks.error, reload: () => setRetry(value => value + 1) }
}
