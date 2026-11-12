import { isCalendarDate } from '../../learning-blocks/calendar'
import { prepareInput } from './input'
import { computeAvailability } from './availability'
import { calculateDemand } from './demand'
import { contains, overlaps, toMinutes } from './intervals'
import type { PlanningInput, ProposedBlock, PlanViolation } from './types'

/** Checks hard constraints independently of the placement heuristic. Existing violations are never "fixed". */
export function validatePlan(input: PlanningInput, blocks: readonly ProposedBlock[]): PlanViolation[] {
  const prepared = prepareInput(input)
  const availability = computeAvailability(prepared)
  const needs = calculateDemand(prepared)
  const violations: PlanViolation[] = []
  const ids = new Set<string>()
  const valid: { block: ProposedBlock; start: number; end: number }[] = []
  for (const block of blocks) {
    const fail = (code: string, message: string) => violations.push({ code, message, proposalId: block.proposalId, date: block.date })
    if (typeof block.proposalId !== 'string' || !block.proposalId.trim() || ids.has(block.proposalId)) fail('proposal-id', 'Vorschlags-IDs müssen vorhanden und eindeutig sein.')
    ids.add(block.proposalId)
    if (!isCalendarDate(block.date) || !prepared.days.includes(block.date)) { fail('week', 'Der Lernblock liegt nicht in der Zielwoche.'); continue }
    let start: number, end: number
    try { start = toMinutes(block.startTime); end = toMinutes(block.endTime) }
    catch { fail('time', 'Ungültige Uhrzeit im Vorschlag.'); continue }
    if (end <= start) { fail('time', 'Der Lernblock muss am selben Tag enden und eine positive Dauer haben.'); continue }
    if (end - start < prepared.profile.minimumBlockMinutes) fail('minimum-duration', 'Die minimale Lernblockdauer wird unterschritten.')
    const module = prepared.modules.find(module => module.id === block.moduleId)
    if (!module) fail('module', 'Der Vorschlag referenziert kein vorhandenes Modul.')
    if (module?.examDate && block.date >= module.examDate) fail('exam-cutoff', 'Am oder nach dem Prüfungstag ist keine automatische Lernzeit erlaubt.')
    const day = availability.days.find(day => day.date === block.date)!
    if (!contains(day.free, { start, end })) fail('unavailable', 'Der Block liegt außerhalb freier zukünftiger Lernzeit oder verletzt den Pausenabstand zu vorhandenen Blöcken.')
    valid.push({ block, start, end })
  }
  for (let i = 0; i < valid.length; i++) for (let j = i + 1; j < valid.length; j++) {
    const a = valid[i].block, b = valid[j].block
    const left = prepared.clock.instantRange(a.date, a.startTime, a.endTime)
    const right = prepared.clock.instantRange(b.date, b.startTime, b.endTime)
    if (overlaps(left, right)) violations.push({ code: 'overlap', proposalId: b.proposalId, message: 'Vorgeschlagene Lernblöcke überschneiden sich.' })
    else if (Math.max(left.start - right.end, right.start - left.end) < prepared.profile.minimumBreakMinutes * 60000) {
      violations.push({ code: 'minimum-break', proposalId: b.proposalId, message: 'Der Abstand zwischen vorgeschlagenen Lernblöcken ist zu kurz.' })
    }
  }
  const proposedMinutes = valid.reduce((sum, entry) => sum + entry.end - entry.start, 0)
  if (proposedMinutes > availability.weeklyBudget) violations.push({ code: 'weekly-budget', message: 'Der Vorschlag überschreitet das verbleibende Wochenbudget.' })
  for (const day of availability.days) {
    const additions = valid.filter(entry => entry.block.date === day.date)
    if (!additions.length) continue
    if (additions.reduce((sum, entry) => sum + entry.end - entry.start, 0) > day.dayBudget) violations.push({ code: 'daily-budget', date: day.date, message: 'Der Vorschlag überschreitet das verbleibende Tagesbudget.' })
    if (new Set([...day.moduleIds, ...additions.map(entry => entry.block.moduleId)]).size > prepared.profile.maxModulesPerDay) {
      violations.push({ code: 'module-limit', date: day.date, message: 'Zu viele unterschiedliche Module an einem Tag.' })
    }
  }
  for (const demand of needs.modules) {
    const total = valid.filter(entry => entry.block.moduleId === demand.module.id).reduce((sum, entry) => sum + entry.end - entry.start, 0)
    if (total > demand.additionalNeededMinutes) violations.push({ code: 'demand', message: `Der Vorschlag überschreitet den zusätzlichen Wochenbedarf von ${demand.module.name}.` })
  }
  return violations
}
