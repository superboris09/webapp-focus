import { parseStoredModule, isTimestamp, isModuleId } from '../../../modules/module.validation'
import { parseBlock } from '../../learning-blocks/validation'
import { weekDays } from '../../learning-blocks/calendar'
import { normalizePlanningSettings } from '../validation'
import { createPlanningClock } from './clock'
import { resolveRules } from './rules'
import type { PlanningInput } from './types'
import { normalizeStudySessions } from '../../sessions/validation'

export class PlanningInputError extends Error {
  constructor(message: string, cause?: unknown) { super(message, { cause }); this.name = 'PlanningInputError' }
}
export function prepareInput(input: PlanningInput) {
  try {
    const settings = normalizePlanningSettings(input.settings)
    if (!settings.profile) throw new Error('Bitte zuerst ein persönliches Wochenprofil speichern.')
    const days = weekDays(input.weekOf)
    if (!isTimestamp(input.planningInstant)) throw new Error('Bitte einen expliziten gültigen ISO-Planungszeitpunkt angeben.')
    const modules = input.modules.map(parseStoredModule).sort((a, b) => a.id.localeCompare(b.id))
    const existingBlocks = input.existingBlocks.map(value => parseBlock(value)).sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime) || a.id.localeCompare(b.id))
    if (new Set(modules.map(module => module.id)).size !== modules.length || new Set(existingBlocks.map(block => block.id)).size !== existingBlocks.length) throw new Error('Doppelte Modul- oder Lernblock-IDs.')
    const sessions = input.sessions === undefined ? undefined : normalizeStudySessions(input.sessions, { planningInstant: input.planningInstant })
    const weeklyGoalAdditions = input.weeklyGoalAdditions ?? []
    if (new Set(weeklyGoalAdditions.map(target => target.moduleId)).size !== weeklyGoalAdditions.length || weeklyGoalAdditions.some(target => !isModuleId(target.moduleId) || !Number.isSafeInteger(target.minutes) || target.minutes < 0)) throw new Error('Ungültige bestätigte Wochenzusätze.')
    return { settings, profile: settings.profile, days, modules, existingBlocks, sessions, weeklyGoalAdditions, planningInstant: input.planningInstant,
      clock: createPlanningClock(settings.profile.timeZone, input.planningInstant), rules: resolveRules(input.rules) }
  } catch (cause) {
    throw new PlanningInputError(cause instanceof Error ? cause.message : 'Ungültige Planungseingaben.', cause)
  }
}
export type PreparedInput = ReturnType<typeof prepareInput>
