import { prepareInput } from './input'
import { computeAvailability, type Availability } from './availability'
import { calculateDemand } from './demand'
import { buildWeekPlan, createModuleSummaries } from './summarizePlan'
import { duration, intersectIntervals, toMinutes, toTime, totalMinutes } from './intervals'
import type { PlanningInput, WeekPlan, ProposedBlock, ModulePlanSummary } from './types'

/** Weighted fair allocation, then a preference/load-aware deterministic placement. */
export function planWeek(input: PlanningInput): WeekPlan {
  const prepared = prepareInput(input)
  const initial = computeAvailability(prepared)
  const needs = calculateDemand(prepared)
  const modules = createModuleSummaries(prepared, needs)
  const blocks: ProposedBlock[] = []
  const minimum = prepared.profile.minimumBlockMinutes
  const preferred = prepared.profile.preferredBlockMinutes
  let availability = initial

  function placement(summary: ModulePlanSummary, current: Availability) {
    const module = prepared.modules.find(module => module.id === summary.moduleId)!
    const candidates: { date: string; start: number; end: number; score: number }[] = []
    for (const day of current.days) {
      if (module.examDate && day.date >= module.examDate) continue
      if (!day.moduleIds.includes(module.id) && day.moduleIds.length >= prepared.profile.maxModulesPerDay) continue
      let wanted = Math.min(preferred, summary.unplannedMinutes, day.dayBudget, current.weeklyBudget)
      // Avoid a sub-minimum final remainder where two valid blocks can meet the goal exactly.
      if (summary.unplannedMinutes > wanted && summary.unplannedMinutes - wanted < minimum && summary.unplannedMinutes - minimum >= minimum) wanted = Math.min(wanted, summary.unplannedMinutes - minimum)
      if (wanted < minimum) continue
      const moduleDayMinutes = [...prepared.existingBlocks, ...blocks].filter(block => block.date === day.date && block.moduleId === module.id)
        .reduce((sum, block) => sum + toMinutes(block.endTime) - toMinutes(block.startTime), 0)
      for (const free of day.free) {
        const starts = [...new Set([free.start, ...day.preferred.map(interval => Math.max(free.start, interval.start))])].sort((a, b) => a - b)
        for (const start of starts) {
          const end = Math.min(start + wanted, free.end)
          if (end - start < minimum) continue
          const preferenceFraction = totalMinutes(intersectIntervals([{ start, end }], day.preferred)) / (end - start)
          const score = day.usedMinutes / Math.max(1, day.maxMinutes) * 4 + moduleDayMinutes / preferred * 0.4 - preferenceFraction
          candidates.push({ date: day.date, start, end, score })
        }
      }
    }
    return candidates.sort((a, b) => a.score - b.score || a.date.localeCompare(b.date) || a.start - b.start || b.end - a.end)[0]
  }

  while (availability.weeklyBudget >= minimum) {
    const ordered = modules.filter(module => module.unplannedMinutes >= minimum).sort((a, b) => {
      const weight = (module: ModulePlanSummary) => (module.priority.score + 1) / (1 + module.proposedMinutes / preferred)
      return weight(b) - weight(a) || a.moduleId.localeCompare(b.moduleId)
    })
    let placed = false
    for (const summary of ordered) {
      const candidate = placement(summary, availability)
      if (!candidate) continue
      const startTime = toTime(candidate.start), endTime = toTime(candidate.end)
      blocks.push({ proposalId: `proposal/${prepared.rules.version}/${prepared.days[0]}/${summary.moduleId}/${candidate.date}/${startTime}-${endTime}`,
        moduleId: summary.moduleId, date: candidate.date, startTime, endTime })
      const minutes = duration(candidate)
      summary.proposedMinutes += minutes
      summary.unplannedMinutes -= minutes
      availability = computeAvailability(prepared, blocks)
      placed = true
      break
    }
    if (!placed) break
  }
  blocks.sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime) || a.moduleId.localeCompare(b.moduleId))
  return buildWeekPlan(input, prepared, initial, needs, modules, blocks)
}
