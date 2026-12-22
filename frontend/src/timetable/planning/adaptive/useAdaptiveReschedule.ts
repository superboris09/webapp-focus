import { useEffect, useMemo, useRef, useState } from 'react'
import { useModules } from '../../../modules/useModules'
import { useSessionActivities } from '../../sessions/useSessionActivities'
import { usePlanningSettings } from '../WeeklyPlanningProvider'
import { canonical, planningSourceVersion } from '../preview'
import { adaptiveOpenGoals, planAdaptiveWeek, editAdaptiveChange, validateAdaptiveChanges } from './engine'
import { applyReschedule, rescheduleExpired } from './service'
import type { ReschedulePreview } from './types'
import type { LearningBlockInput } from '../../learning-blocks/types'
import { carryoverAdditions } from '../../review/goals'
import { t } from '../../../i18n/translate'
import { useI18n } from '../../../i18n'

export function useAdaptiveReschedule(week: string) {
  const { language } = useI18n()
  const modules = useModules(), planning = usePlanningSettings(), activity = useSessionActivities()
  const [instant, setInstant] = useState(() => new Date().toISOString())
  const [preview, setPreview] = useState<ReschedulePreview | null>(null)
  const [dismissed, setDismissed] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const [error, setError] = useState(''), [success, setSuccess] = useState('')
  const pending = useRef(false)
  useEffect(() => {
    const refresh = () => setInstant(new Date().toISOString())
    refresh()
    const timer = window.setInterval(refresh, 30000)
    window.addEventListener('focus', refresh)
    return () => { window.clearInterval(timer); window.removeEventListener('focus', refresh) }
  }, [activity.document?.revision])
  const ready = modules.hasLoaded && planning.hasLoaded && activity.hasLoaded && !!planning.document?.settings.profile
    && !modules.error && !planning.error && !activity.error
  const busy = activity.isLoading || activity.isSaving || modules.isLoading || modules.isSaving || planning.isLoading || planning.isSaving
  const sourceVersion = planningSourceVersion(modules.modules, activity.document?.blocks ?? [], planning.document, activity.document?.revision ?? 0)
  const analyzed = useMemo(() => {
    if (!ready || !planning.document || !activity.document) return { plan: null, error: '' }
    try { return { plan: planAdaptiveWeek({ weekOf: week, planningInstant: instant, settings: planning.document.settings,
      modules: modules.modules, existingBlocks: activity.document.blocks, sessions: activity.document.sessions, lockedBlockIds: activity.document.lockedBlockIds ?? [],
      weeklyGoalAdditions: carryoverAdditions(activity.document.carryoverReceipts, week) }), error: '' } }
    catch (cause) { return { plan: null, error: cause instanceof Error ? cause.message : t('timetable.adaptive.checkFailedShort') } }
  }, [week, instant, modules.modules, planning.document, activity.document, ready, language])
  const analysis = analyzed.plan
  const active = preview?.plan.weekStart === week ? preview : null
  const stale = !!active && (active.sourceVersion !== sourceVersion || active.activityVersion !== canonical(activity.document) || rescheduleExpired(active, instant))
  const relevant = !!active || !!analysis?.needsAttention && dismissed !== `${week}/${sourceVersion}`
  function open() {
    if (!analysis || busy || !ready) return
    setPreview({ ...structuredClone(analysis), operationId: crypto.randomUUID(), sourceVersion, activityRevision: activity.document!.revision,
      activityVersion: canonical(activity.document),
      planningRevision: planning.document!.revision, createdAt: instant, edited: false })
    setEditing(null); setError(''); setSuccess('')
  }
  function discard() {
    if (pending.current) return
    setPreview(null); setEditing(null); setDismissed(`${week}/${sourceVersion}`); setError('')
  }
  function edit(proposalId: string, input: LearningBlockInput) {
    if (!active || stale || busy) throw new Error(t('timetable.adaptive.staleRecalc'))
    const current = { ...active, input: { ...active.input, planningInstant: new Date().toISOString() } }
    setPreview({ ...active, ...editAdaptiveChange(current, proposalId, input), edited: true }); setEditing(null)
  }
  function omit(index: number) {
    if (!active || stale || busy) return
    try {
      const changes = active.changes.filter((_, i) => i !== index)
      const input = { ...active.input, planningInstant: new Date().toISOString() }
      setPreview({ ...active, input, changes, unchangedIds: input.existingBlocks.filter(block => !changes.some(change => change.kind !== 'add' && change.before.id === block.id)).map(block => block.id),
        openGoals: adaptiveOpenGoals(input, changes), edited: true, plan: validateAdaptiveChanges(input, changes) }); setError('')
    } catch (cause) { setError(cause instanceof Error ? cause.message : t('timetable.adaptive.cannotOmit')) }
  }
  async function accept() {
    if (!active || stale || busy || pending.current || editing) return
    pending.current = true; setError('')
    try {
      const result = await applyReschedule(activity.store, active)
      setPreview(null); setEditing(null)
      setSuccess(result.alreadyApplied ? t('timetable.adaptive.alreadyApplied') : t('timetable.adaptive.applied'))
    } catch (cause) {
      setInstant(new Date().toISOString())
      setError(cause instanceof Error ? cause.message : t('timetable.adaptive.acceptFailed'))
      try { await activity.store.reload() } catch { /* Existing source errors remain visible. */ }
    } finally { pending.current = false }
  }
  return { analysis, analysisError: analyzed.error, active, relevant, stale, busy, ready, error, success, editing, setEditing, open, discard, edit, omit, accept, modules: modules.modules,
    proposals: active?.changes.flatMap(change => change.kind === 'remove' ? [] : [change.after]) ?? [],
    labels: Object.fromEntries(active?.changes.flatMap(change => change.kind === 'add' ? [] : [[change.before.id, change.kind === 'remove' ? t('timetable.adaptive.willRemove') : t('timetable.adaptive.willMove')]]) ?? []) as Record<string, string> }
}
