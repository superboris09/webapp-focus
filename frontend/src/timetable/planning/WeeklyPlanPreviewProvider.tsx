import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ModuleContext } from '../../modules/ModuleProvider'
import { useModules } from '../../modules/useModules'
import { LearningBlockContext, useLearningBlocks } from '../learning-blocks/LearningBlockProvider'
import { localDate } from '../learning-blocks/calendar'
import type { LearningBlockInput } from '../learning-blocks/types'
import { usePlanningSettings } from './WeeklyPlanningProvider'
import { resolveCommitments } from './engine/commitments'
import { createPlanningClock } from './engine/clock'
import { createPreview, discardPreview, editPreviewBlock, previewForWeek, previewHasExpired, previewIsStale, readPlanningSources,
  removePreviewBlock, selectedWeek, type PlanPreview } from './preview'
import { reloadPlanningSources, watchPlanningStorage } from './storageChanges'
import { PlanAcceptanceConflictError } from '../learning-blocks/repository'

function usePreviewController() {
  const moduleState = useModules()
  useLearningBlocks() // Subscribe to this existing store; don't create a second saved-block state.
  const planningState = usePlanningSettings()
  const modules = useContext(ModuleContext)!, blocks = useContext(LearningBlockContext)!
  const sources = useMemo(() => ({ modules, blocks, planning: planningState.store }), [modules, blocks, planningState.store])
  const current = readPlanningSources(sources)
  const [now, setNow] = useState(() => new Date().toISOString())
  const profile = planningState.document?.settings.profile
  const today = profile ? createPlanningClock(profile.timeZone, now).today : localDate()
  const [week, setWeek] = useState(() => selectedWeek(today))
  const weekChosen = useRef(false)
  const [preview, setPreview] = useState<PlanPreview | null>(null)
  const [generating, setGenerating] = useState(false), [error, setError] = useState('')
  const [accepting, setAccepting] = useState(false), [success, setSuccess] = useState('')
  const acceptingRef = useRef(false)
  const [external, setExternal] = useState({ epoch: 0, pending: 0 })
  const externalRef = useRef({ epoch: 0, pending: 0 })
  const generatingRef = useRef(false), mounted = useRef(true)
  useEffect(() => {
    if (!weekChosen.current && !preview && profile) setWeek(selectedWeek(today))
  }, [profile?.timeZone, today, preview])
  useEffect(() => {
    mounted.current = true
    const interval = window.setInterval(() => setNow(new Date().toISOString()), 30000)
    return () => { mounted.current = false; window.clearInterval(interval) }
  }, [])
  const refreshSources = useCallback(async (externalChange: boolean) => {
    externalRef.current = { epoch: externalRef.current.epoch + (externalChange ? 1 : 0), pending: externalRef.current.pending + 1 }
    setExternal({ ...externalRef.current })
    if (!externalChange) setError('')
    try { await reloadPlanningSources(sources) }
    catch (cause) {
      if (mounted.current) setError(cause instanceof Error ? cause.message : 'Änderungen aus einem anderen Browser-Tab konnten nicht geladen werden.')
    } finally {
      externalRef.current.pending--
      if (mounted.current) setExternal({ ...externalRef.current })
    }
  }, [sources])
  useEffect(() => watchPlanningStorage(window, () => { void refreshSources(true) }), [refreshSources])
  const active = previewForWeek(preview, week)
  const sourceStale = !!preview && previewIsStale(preview, current.sourceVersion, external.epoch)
  const timeStale = useMemo(() => !!preview && !preview.invalidated && previewHasExpired(preview, now), [preview, now])
  const stale = sourceStale || timeStale
  useEffect(() => {
    if (preview && !preview.invalidated && stale) setPreview(previous => previous ? { ...previous, invalidated: true } : previous)
  }, [stale, preview])
  const commitments = useMemo(() => planningState.document ? resolveCommitments(planningState.document.settings, week) : [], [planningState.document, week])
  const reasons = [...current.reasons, ...(external.pending ? ['Änderungen aus einem anderen Browser-Tab werden geprüft.'] : [])]
  const editingBlocked = stale || reasons.length > 0 || generating || accepting

  async function generate() {
    if (generatingRef.current || acceptingRef.current || externalRef.current.pending) return
    generatingRef.current = true; setGenerating(true); setError(''); setSuccess('')
    try {
      await new Promise<void>(resolve => window.setTimeout(resolve, 0))
      if (!mounted.current) return
      if (externalRef.current.pending) throw new Error('Bitte das Laden der Änderungen aus dem anderen Tab abwarten.')
      const instant = new Date().toISOString()
      const next = createPreview(sources, week, instant, `plan/${crypto.randomUUID()}`, externalRef.current.epoch)
      setPreview(next); setNow(instant)
    } catch (cause) { if (mounted.current) setError(cause instanceof Error ? cause.message : 'Der Wochenplan konnte nicht berechnet werden.') }
    finally { generatingRef.current = false; if (mounted.current) setGenerating(false) }
  }
  function ensureEditable(): PlanPreview {
    const latest = readPlanningSources(sources)
    if (acceptingRef.current || !active || !latest.ready || externalRef.current.pending || previewHasExpired(active, new Date().toISOString())) throw new Error('Bitte aktuelle Daten laden und einen neuen Vorschlag erstellen.')
    if (previewIsStale(active, latest.sourceVersion, externalRef.current.epoch)) throw new Error('Dieser Vorschlag ist veraltet. Bitte neu erstellen.')
    return active
  }
  function apply(proposalId: string, input: LearningBlockInput) {
    const editable = ensureEditable()
    setPreview(editPreviewBlock(editable, proposalId, input, readPlanningSources(sources).sourceVersion, externalRef.current.epoch, new Date().toISOString()))
  }
  function remove(proposalId: string) {
    const editable = ensureEditable()
    setPreview(removePreviewBlock(editable, proposalId, readPlanningSources(sources).sourceVersion, externalRef.current.epoch, new Date().toISOString()))
  }
  function changeWeek(date: string) { weekChosen.current = true; setWeek(selectedWeek(date)); setError('') }
  function discard() { if (!acceptingRef.current) { setPreview(discardPreview()); setError(''); setSuccess('') } }
  async function accept() {
    if (acceptingRef.current || generatingRef.current || externalRef.current.pending || !active) return false
    acceptingRef.current = true; setAccepting(true); setError(''); setSuccess('')
    try {
      const latest = readPlanningSources(sources)
      if (!latest.ready) throw new Error(latest.reasons.join(' '))
      const result = await blocks.acceptPlan({ preview: active, externalEpoch: externalRef.current.epoch })
      if (mounted.current) {
        setPreview(null)
        setSuccess(result.alreadyAccepted ? 'Dieser Wochenplan wurde bereits übernommen. Es wurden keine weiteren Lernblöcke angelegt.'
          : result.receipt.blockIds.length === 1 ? 'Wochenplan übernommen: 1 Lernblock ist jetzt gespeichert.'
            : `Wochenplan übernommen: ${result.receipt.blockIds.length} Lernblöcke sind jetzt gespeichert.`)
      }
      return true
    } catch (cause) {
      if (mounted.current) {
        setError(cause instanceof Error ? cause.message : 'Der Wochenplan konnte nicht übernommen werden.')
        if (cause instanceof PlanAcceptanceConflictError) setPreview(previous => previous ? { ...previous, invalidated: true } : previous)
      }
      // Read-only recovery clears a transient failed-write status when the existing data are still readable.
      // A failed read never replaces the proposal or the last loaded records with empty data.
      try { await reloadPlanningSources(sources) } catch { /* Source errors remain visible in their stores. */ }
      return false
    } finally { acceptingRef.current = false; if (mounted.current) setAccepting(false) }
  }
  return { week, changeWeek, preview, active, today, timeZone: profile?.timeZone, commitments, stale, reasons, editingBlocked,
    generating, accepting, success, error, setError, modules: moduleState.modules, generate, apply, remove, discard, accept,
    reload: () => refreshSources(false) }
}

const WeeklyPlanPreviewContext = createContext<ReturnType<typeof usePreviewController> | null>(null)
/** Mounted once at the Timetable layout, preserving transient proposals across its child routes. */
export function WeeklyPlanPreviewProvider({ children }: { children: ReactNode }) {
  return <WeeklyPlanPreviewContext.Provider value={usePreviewController()}>{children}</WeeklyPlanPreviewContext.Provider>
}
export function useWeeklyPlanPreview() {
  const context = useContext(WeeklyPlanPreviewContext)
  if (!context) throw new Error('Die Wochenplan-Vorschau benötigt einen WeeklyPlanPreviewProvider.')
  return context
}
