import { prepareInput } from '../engine/input'
import { planWeek } from '../engine/planWeek'
import { summarizePlan } from '../engine/summarizePlan'
import { validatePlan } from '../engine/validatePlan'
import { toMinutes, toTime } from '../engine/intervals'
import { normalizeBlock, parseBlock } from '../../learning-blocks/validation'
import type { LearningBlock } from '../../learning-blocks/types'
import type { AdaptiveChange, AdaptiveInput, AdaptivePlan } from './types'
import { weekDays } from '../../learning-blocks/calendar'

const length = (block: { startTime: string; endTime: string }) => toMinutes(block.endTime) - toMinutes(block.startTime)
export function adaptiveOpenGoals(input: AdaptiveInput, changes: readonly AdaptiveChange[]) {
  const days = weekDays(input.weekOf)
  return [...(input.sessions ?? []).flatMap(session => session.kind === 'planned' && days.includes(session.planned.date)
    && session.outcome !== 'completed' && session.planned.goal ? [{ moduleId: session.planned.moduleId, goal: session.planned.goal,
      reason: session.outcome === 'partial' ? 'Das Lernziel wurde nur teilweise geschafft.' : session.outcome === 'changed' ? 'Es wurde ein anderes Modul gelernt.' : 'Die Lerneinheit ist ausgefallen.' }] : []),
  ...changes.flatMap(change => change.kind === 'remove' && change.before.goal ? [{ moduleId: change.before.moduleId, goal: change.before.goal,
    reason: 'Der Termin entfällt; die fachliche Zielerreichung wurde dadurch nicht bestätigt.' }] : [])]
}
export function movableBlock(input: AdaptiveInput, block: LearningBlock): boolean {
  const prepared = prepareInput(input)
  return block.source === 'planner' && !input.lockedBlockIds?.includes(block.id)
    && prepared.days.includes(block.date) && prepared.clock.instantRange(block.date, block.startTime, block.endTime).start > Date.parse(input.planningInstant)
    && !prepared.sessions?.some(session => session.kind === 'planned' && session.planned.blockId === block.id)
}

/** Shared final-state validator, used for generated, edited and accepted adaptive proposals. */
export function validateAdaptiveChanges(input: AdaptiveInput, changes: readonly AdaptiveChange[]) {
  const affected = changes.flatMap(change => change.kind === 'add' ? [] : [change.before.id])
  if (new Set(affected).size !== affected.length) throw new Error('Ein Lernblock darf nur einmal verändert werden.')
  for (const change of changes) {
    if (change.kind !== 'add') {
      const current = input.existingBlocks.find(block => block.id === change.before.id)
      if (!current || JSON.stringify(parseBlock(current)) !== JSON.stringify(parseBlock(change.before)) || !movableBlock(input, current as LearningBlock)) throw new Error('Ein geschützter, vergangener oder bereits rückgemeldeter Lernblock darf nicht verändert werden.')
    }
    if (change.kind !== 'remove') normalizeBlock(change.after)
  }
  const remaining = input.existingBlocks.filter(block => !affected.includes(block.id))
  const proposals = changes.flatMap(change => change.kind === 'remove' ? [] : [change.after])
  const validationInput = { ...input, existingBlocks: remaining }
  const issues = validatePlan(validationInput, proposals)
  if (issues.length) throw new Error([...new Set(issues.map(issue => issue.message))].join(' '))
  return summarizePlan(validationInput, proposals)
}

/** Orchestrates the existing planner; no alternative allocation or time-window algorithm. */
export function planAdaptiveWeek(input: AdaptiveInput): AdaptivePlan {
  input = { ...input, sessions: input.sessions ?? [] }
  const prepared = prepareInput(input)
  const original = prepared.existingBlocks
  const candidates = original.filter(block => movableBlock(input, block)).sort((a, b) => b.date.localeCompare(a.date) || b.startTime.localeCompare(a.startTime) || a.id.localeCompare(b.id))
  const candidateIds = new Set(candidates.map(block => block.id))
  const protectedIds = original.filter(block => !candidateIds.has(block.id)).map(block => block.id)
  const openGoals = adaptiveOpenGoals(input, [])
  const protectedConflicts: string[] = []
  const removed = new Map<string, { block: LearningBlock; reason: string; replace: boolean }>()
  const shortened = new Map<string, AdaptiveChange & { kind: 'move' }>()
  let remaining = [...original]
  // Availability changes must also be detected if weekly goals were already covered.
  for (const block of [...candidates, ...original.filter(block => !candidateIds.has(block.id))].filter(block => prepared.days.includes(block.date))) {
    const other = remaining.filter(other => other.id !== block.id)
    const issues = validatePlan({ ...input, existingBlocks: other }, [{ ...block, proposalId: `check/${block.id}` }])
      .filter(issue => ['unavailable', 'exam-cutoff', 'daily-budget', 'weekly-budget', 'module-limit', 'minimum-duration'].includes(issue.code))
    if (!issues.length) continue
    // Historical and reported blocks are immutable and are not treated as future scheduling conflicts.
    const start = prepared.clock.instantRange(block.date, block.startTime, block.endTime).start
    if (start <= Date.parse(input.planningInstant) || prepared.sessions?.some(session => session.kind === 'planned' && session.planned.blockId === block.id)) continue
    if (candidateIds.has(block.id)) {
      removed.set(block.id, { block, reason: 'Der bisherige Termin passt nicht mehr zu Verfügbarkeit oder Zeitlimits.', replace: true })
      remaining = remaining.filter(other => other.id !== block.id)
    } else protectedConflicts.push(`Der geschützte Lernblock am ${block.date} um ${block.startTime} widerspricht den aktuellen Einstellungen. Bitte prüfe ihn manuell.`)
  }
  // Respect actual time and reduced targets. Prefer a single shortening to moving a whole day.
  for (const block of candidates.filter(block => !removed.has(block.id))) {
    const summary = planWeek({ ...input, existingBlocks: remaining }).modules.find(summary => summary.moduleId === block.moduleId)
    if (!summary || summary.demandSource === 'unknown' || summary.demandSource === 'excluded') continue
    const surplus = Math.max(0, (summary.actualMinutes ?? 0) + (summary.futureReservedMinutes ?? 0) - summary.requestedMinutes,
      summary.remainingTotalMinutes === null || summary.remainingTotalMinutes === undefined ? 0 : (summary.futureReservedMinutes ?? 0) - summary.remainingTotalMinutes)
    if (surplus >= length(block)) {
      removed.set(block.id, { block, reason: 'Die verbleibenden Lernzeiten und die tatsächliche Leistung decken das Zeitlernziel bereits ab.', replace: false })
      remaining = remaining.filter(other => other.id !== block.id)
    } else {
      const reduction = Math.min(Math.floor(surplus), length(block) - prepared.profile.minimumBlockMinutes)
      if (reduction <= 0) continue
      const after = { ...normalizeBlock(block), endTime: toTime(toMinutes(block.endTime) - reduction), proposalId: `adjust/${block.id}` }
      shortened.set(block.id, { kind: 'move', before: block, after, reason: 'Bereits geleistete Lernzeit oder ein kleineres Wochenziel erlauben einen kürzeren Termin.' })
      remaining = remaining.map(other => other.id === block.id ? { ...other, ...after } : other)
    }
  }
  // First use free windows while retaining every other appointment.
  let plan = planWeek({ ...input, existingBlocks: remaining })
  // Only release an additional automatic block if the existing planner proves a better coverage.
  for (const block of candidates.filter(block => !removed.has(block.id) && !shortened.has(block.id))) {
    if (plan.unplannedMinutes <= 0) break
    const trialBlocks = remaining.filter(other => other.id !== block.id)
    const trial = planWeek({ ...input, existingBlocks: trialBlocks })
    if (trial.unplannedMinutes < plan.unplannedMinutes) {
      remaining = trialBlocks; plan = trial
      removed.set(block.id, { block, reason: 'Eine andere Verteilung deckt mehr offenen Lernbedarf ab.', replace: true })
    }
  }
  const changes: AdaptiveChange[] = [...shortened.values()]
  const pool = [...removed.values()]
  for (const proposal of plan.blocks) {
    const match = pool.find(item => item.replace && item.block.moduleId === proposal.moduleId)
    const goal = match?.block.goal ?? openGoals.find(goal => goal.moduleId === proposal.moduleId)?.goal ?? ''
    const after = { ...proposal, goal }
    if (match) {
      changes.push({ kind: 'move', before: match.block, after, reason: match.reason })
      pool.splice(pool.indexOf(match), 1)
    } else changes.push({ kind: 'add', after, reason: 'Freie Lernzeit wird für den noch offenen Zeitbedarf genutzt.' })
  }
  for (const item of pool) {
    changes.push({ kind: 'remove', before: item.block, reason: item.reason })
  }
  // Removing and reinserting an identical block is not a meaningful calendar change.
  const meaningful = changes.filter(change => change.kind !== 'move' || (['moduleId', 'date', 'startTime', 'endTime', 'goal'] as const).some(key => change.before[key] !== change.after[key]))
  const finalPlan = validateAdaptiveChanges(input, meaningful)
  const weekActivity = original.some(block => prepared.days.includes(block.date)) || (prepared.sessions ?? []).some(session => session.allocations.some(part => prepared.days.includes(part.date)) || session.kind === 'planned' && prepared.days.includes(session.planned.date))
  return { input: structuredClone(input), changes: meaningful, unchangedIds: original.filter(block => !meaningful.some(change => change.kind !== 'add' && change.before.id === block.id)).map(block => block.id),
    protectedIds, openGoals: adaptiveOpenGoals(input, meaningful), protectedConflicts, plan: finalPlan,
    needsAttention: weekActivity && (meaningful.length > 0 || finalPlan.unplannedMinutes > 0 || protectedConflicts.length > 0) }
}

export function editAdaptiveChange(plan: AdaptivePlan, proposalId: string, value: unknown): AdaptivePlan {
  const after = normalizeBlock(value)
  if (!plan.changes.some(change => change.kind !== 'remove' && change.after.proposalId === proposalId)) throw new Error('Dieser Vorschlag wurde nicht gefunden.')
  const changes = plan.changes.map(change => change.kind !== 'remove' && change.after.proposalId === proposalId ? { ...change, after: { ...after, proposalId } } : change)
  return { ...plan, changes, openGoals: adaptiveOpenGoals(plan.input, changes), plan: validateAdaptiveChanges(plan.input, changes) }
}
