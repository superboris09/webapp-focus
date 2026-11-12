import type { PreparedInput } from './input'
import type { PlanningWarning } from './types'
import { toMinutes } from './intervals'

export function dayDistance(from: string, to: string): number {
  return (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000
}

export function calculateDemand(input: PreparedInput) {
  const warnings: PlanningWarning[] = []
  const modules = input.modules.map(module => {
    const demand = input.settings.moduleDemands.find(demand => demand.moduleId === module.id)
    const blocks = input.existingBlocks.filter(block => block.moduleId === module.id && block.date >= input.days[0] && block.date <= input.days[6])
    const length = (block: typeof blocks[number]) => toMinutes(block.endTime) - toMinutes(block.startTime)
    const existingMinutes = blocks.reduce((sum, block) => sum + length(block), 0)
    const creditedMinutes = blocks.filter(block => !module.examDate || block.date < module.examDate).reduce((sum, block) => sum + length(block), 0)
    const horizonStart = input.days[0] > input.clock.today ? input.days[0] : input.clock.today
    let requestedMinutes = 0
    let source: 'weekly-target' | 'remaining-effort' | 'unknown' | 'excluded' = 'unknown'
    if (module.examDate && module.examDate <= horizonStart) {
      source = 'excluded'
      warnings.push({ code: 'exam-cutoff', moduleId: module.id, message: `${module.name}: Die Prüfung liegt am oder vor dem ersten planbaren Tag. Es wird keine neue Lernzeit eingeplant.` })
    } else if (demand?.weeklyTargetMinutes !== null && demand?.weeklyTargetMinutes !== undefined) {
      source = 'weekly-target'
      requestedMinutes = demand.weeklyTargetMinutes
      if (demand.remainingMinutes !== null) {
        if (requestedMinutes > demand.remainingMinutes) warnings.push({ code: 'weekly-target-capped', moduleId: module.id, message: `${module.name}: Das Wochenziel wird auf den ausdrücklich angegebenen Restaufwand begrenzt.` })
        requestedMinutes = Math.min(requestedMinutes, demand.remainingMinutes)
      }
    } else if (demand?.remainingMinutes === 0) {
      source = 'remaining-effort'
    } else if (demand?.remainingMinutes !== null && demand?.remainingMinutes !== undefined && module.examDate) {
      source = 'remaining-effort'
      const remainingWeeks = Math.max(1, Math.ceil(dayDistance(horizonStart, module.examDate) / 7))
      requestedMinutes = Math.ceil(demand.remainingMinutes / remainingWeeks)
    } else {
      warnings.push({ code: 'missing-demand', moduleId: module.id, message: `${module.name}: Bitte ein Wochenlernziel oder einen Restaufwand mit zukünftigem Prüfungsdatum angeben. Unbekannter Aufwand wird nicht als null interpretiert.` })
    }
    if (blocks.some(block => module.examDate && block.date >= module.examDate)) warnings.push({ code: 'existing-after-exam', moduleId: module.id, message: `${module.name}: Vorhandene Blöcke am oder nach dem Prüfungstag bleiben erhalten, zählen aber nicht als Prüfungsvorbereitung.` })
    return { module, demand, requestedMinutes, existingMinutes, creditedMinutes,
      additionalNeededMinutes: Math.max(0, requestedMinutes - creditedMinutes), demandSource: source }
  })
  for (const demand of input.settings.moduleDemands) if (!input.modules.some(module => module.id === demand.moduleId)) {
    warnings.push({ code: 'orphan-demand', moduleId: demand.moduleId, message: 'Lernbedarf eines gelöschten Moduls wird nicht automatisch eingeplant und bleibt unverändert.' })
  }
  for (const block of input.existingBlocks) if (input.days.includes(block.date) && !input.modules.some(module => module.id === block.moduleId)) {
    warnings.push({ code: 'orphan-block', moduleId: block.moduleId, date: block.date, message: 'Ein Lernblock eines gelöschten Moduls belegt weiterhin Zeit, Budget und einen Modulplatz.' })
  }
  return { modules, warnings }
}
export type ModuleDemand = ReturnType<typeof calculateDemand>['modules'][number]
