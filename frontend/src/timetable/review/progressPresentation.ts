import { weekStart } from '../learning-blocks/calendar'
import { weeklyReport } from './report'
import type { WeeklyReportInput } from './types'
import { t } from '../../i18n/translate'

/** Read-only presentation adapter. All inclusion/time-zone rules remain in weeklyReport. */
export function allMissingFeedback(input: WeeklyReportInput, selected: ReturnType<typeof weeklyReport>) {
  const weeks = new Set([selected.weekStart, ...input.document.blocks.map(block => weekStart(block.date)), ...input.document.archivedBlocks.map(entry => weekStart(entry.block.date))])
  const rows = new Map<string, typeof selected.missingBlocks[number] & { timeZone: string; moduleName: string }>()
  for (const week of weeks) {
    const report = week === selected.weekStart ? selected : weeklyReport({ ...input, weekOf: week })
    for (const block of report.missingBlocks) rows.set(block.id, { ...block, timeZone: report.timeZone, moduleName: report.modules.find(module => module.moduleId === block.moduleId)?.name ?? t('timetable.deletedModule') })
  }
  return [...rows.values()].sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime) || a.id.localeCompare(b.id))
}

export function documentedWeeklyGoal(report: ReturnType<typeof weeklyReport>) {
  const known = report.modules.filter(module => module.effectiveTargetMinutes !== null)
  return {
    minutes: report.snapshot && known.length ? known.reduce((sum, module) => sum + module.effectiveTargetMinutes!, 0) : null,
    partial: known.length > 0 && known.length < report.modules.length,
  }
}
