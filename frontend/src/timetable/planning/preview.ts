import type { ModuleStore } from '../../modules/module.store'
import type { LearningBlockStore } from '../learning-blocks/store'
import type { PlanningStore } from './store'
import type { PlanningInput, ProposedBlock, WeekPlan } from './engine/types'
import { planWeek } from './engine/planWeek'
import { summarizePlan } from './engine/summarizePlan'
import { validatePlan } from './engine/validatePlan'
import { LearningBlockValidationError, normalizeBlock } from '../learning-blocks/validation'
import { weekStart, weekDays } from '../learning-blocks/calendar'
import { createPlanningClock } from './engine/clock'
import type { DeepReadonly, PlanningDocument } from './types'
import { carryoverAdditions } from '../review/goals'

/** Read-only access: the proposal workflow cannot call any persistent create/update/remove/save method. */
export type PlanningSources = {
  modules: Pick<ModuleStore, 'getSnapshot' | 'reload'>
  blocks: Pick<LearningBlockStore, 'getSnapshot' | 'reload'>
  planning: Pick<PlanningStore, 'getSnapshot' | 'reload'>
}
export type PreviewBlock = ProposedBlock & { goal: string }
export type PlanPreview = {
  planId: string
  previewRevision: number
  sourceVersion: string
  planningRevision: number
  externalEpoch: number
  invalidated: boolean
  edited: boolean
  lastValidatedAt: string
  input: PlanningInput
  plan: Omit<WeekPlan, 'blocks'> & { blocks: PreviewBlock[] }
}

export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (value !== null && typeof value === 'object') return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`).join(',')}}`
  return JSON.stringify(value)
}

export function planningSourceVersion(modules: PlanningInput['modules'], blocks: PlanningInput['existingBlocks'], planning: DeepReadonly<PlanningDocument> | null, activityRevision = 0): string {
  return canonical({ modules: [...modules].sort((a, b) => a.id.localeCompare(b.id)), blocks: [...blocks].sort((a, b) => a.id.localeCompare(b.id)), planning, activityRevision })
}

export function readPlanningSources(sources: PlanningSources) {
  // Synchronous reads in one JS turn: no awaits or separate asynchronous fetches between snapshots.
  const modules = sources.modules.getSnapshot(), blocks = sources.blocks.getSnapshot(), planning = sources.planning.getSnapshot()
  const reasons: string[] = []
  for (const [name, state] of [['Module', modules], ['Lernblöcke', blocks], ['Planungseinstellungen', planning]] as const) {
    if (!state.hasLoaded || state.isLoading || state.isSaving) reasons.push(`${name} müssen vollständig geladen sein; laufende Änderungen bitte abwarten.`)
    if (state.error) reasons.push(`${name}: ${state.error.message}`)
  }
  if (planning.hasLoaded && !planning.document?.settings.profile) reasons.push('Speichere zuerst deine Lernzeiten unter Planungseinstellungen.')
  if (modules.hasLoaded && !modules.modules.length) reasons.push('Lege zuerst mindestens ein Modul an.')
  const sourceVersion = planningSourceVersion(modules.modules, blocks.blocks, planning.document, blocks.activityRevision ?? 0)
  return { modules, blocks, planning, sourceVersion, reasons, ready: reasons.length === 0 }
}

export function createPreview(sources: PlanningSources, weekOf: string, planningInstant: string, planId: string, externalEpoch = 0): PlanPreview {
  const current = readPlanningSources(sources)
  if (!current.ready || !current.planning.document) throw new Error(current.reasons.join(' '))
  if (!planId.trim()) throw new Error('Der Vorschlag benötigt eine Plan-ID.')
  const input: PlanningInput = structuredClone({ weekOf: weekStart(weekOf), planningInstant,
    modules: current.modules.modules, existingBlocks: current.blocks.blocks, sessions: current.blocks.sessions ?? [], settings: current.planning.document.settings,
    weeklyGoalAdditions: carryoverAdditions(current.blocks.carryoverReceipts, weekOf) })
  const plan = planWeek(input)
  return { planId, previewRevision: 0, sourceVersion: current.sourceVersion, planningRevision: current.planning.document.revision,
    externalEpoch, invalidated: false, edited: false, lastValidatedAt: planningInstant, input, plan: { ...plan, blocks: plan.blocks.map(block => ({ ...block, goal: '' })) } }
}

export function previewIsStale(preview: PlanPreview, sourceVersion: string, externalEpoch: number): boolean {
  return preview.invalidated || preview.sourceVersion !== sourceVersion || preview.externalEpoch !== externalEpoch
}
export function previewForWeek(preview: PlanPreview | null, weekOf: string): PlanPreview | null {
  return preview?.plan.weekStart === weekStart(weekOf) ? preview : null
}
export function selectedWeek(date: string): string { const days = weekDays(date); return days[0] }
export function previewHasExpired(preview: PlanPreview, instant: string): boolean {
  const clock = createPlanningClock(preview.plan.timeZone, instant)
  if (clock.today !== createPlanningClock(preview.plan.timeZone, preview.lastValidatedAt).today) return true
  return preview.plan.blocks.some(block => Date.parse(instant) > clock.instantRange(block.date, block.startTime, block.endTime).start)
}

function assertFresh(preview: PlanPreview, sourceVersion: string, externalEpoch: number) {
  if (previewIsStale(preview, sourceVersion, externalEpoch)) throw new Error('Dieser Vorschlag ist veraltet. Bitte einen neuen Wochenplan erstellen.')
}
function updatePreview(preview: PlanPreview, blocks: PreviewBlock[], planningInstant: string): PlanPreview {
  const validationInput = { ...preview.input, planningInstant }
  const issues = validatePlan(validationInput, blocks)
  if (issues.length) {
    const fields: Record<string, string> = {}
    for (const issue of issues) {
      const field = issue.code === 'module' || issue.code === 'demand' ? 'moduleId' : issue.code === 'week' || issue.code === 'exam-cutoff' ? 'date' : issue.code === 'minimum-duration' ? 'endTime' : 'startTime'
      fields[field] = [fields[field], issue.message].filter(Boolean).join(' ')
    }
    throw new LearningBlockValidationError(fields)
  }
  const sorted = [...blocks].sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime) || a.proposalId.localeCompare(b.proposalId))
  const plan = summarizePlan(validationInput, sorted)
  return { ...preview, previewRevision: preview.previewRevision + 1, edited: true, lastValidatedAt: planningInstant, plan: { ...plan, blocks: sorted } }
}
export function editPreviewBlock(preview: PlanPreview, proposalId: string, input: unknown, sourceVersion: string, externalEpoch: number, planningInstant = preview.lastValidatedAt): PlanPreview {
  assertFresh(preview, sourceVersion, externalEpoch)
  if (!preview.plan.blocks.some(block => block.proposalId === proposalId)) throw new Error('Dieser Vorschlagsblock existiert nicht mehr.')
  const value = normalizeBlock(input)
  return updatePreview(preview, preview.plan.blocks.map(block => block.proposalId === proposalId ? { ...value, proposalId: block.proposalId } : block), planningInstant)
}
export function removePreviewBlock(preview: PlanPreview, proposalId: string, sourceVersion: string, externalEpoch: number, planningInstant = preview.lastValidatedAt): PlanPreview {
  assertFresh(preview, sourceVersion, externalEpoch)
  if (!preview.plan.blocks.some(block => block.proposalId === proposalId)) throw new Error('Dieser Vorschlagsblock existiert nicht mehr.')
  return updatePreview(preview, preview.plan.blocks.filter(block => block.proposalId !== proposalId), planningInstant)
}
/** Explicitly returns only transient state. No repository dependency or cleanup write. */
export function discardPreview(): null { return null }
