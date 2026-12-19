import { emptyActivityDocument, type LearningActivityDocument, type WeeklyGoalSnapshot } from '../learning-activity/types'
import { block, fixture, id, module, timestamp } from '../planning/engine/fixtures'
import { allocation, session } from '../sessions/fixtures'
import { applySessionCommand } from '../sessions/commands'
import { previewFixture } from '../planning/previewFixtures'
import type { WeeklyReportInput } from './types'

export const reportNow = '2026-11-09T07:00:00.000Z'
export function reference(minutes: number | null = 360): WeeklyGoalSnapshot {
  return { id: id(900), weekStart: '2026-11-02', timeZone: 'Europe/Berlin', revision: 1, createdAt: timestamp, sourcePlanningRevision: 1,
    sourceActivityRevision: 0, source: { kind: 'explicit', referenceId: id(901) }, targets: [{ moduleId: id(1), minutes, name: 'TM3' }] }
}
export function reportDocument(actualMinutes = 240, target: number | null = 360): LearningActivityDocument {
  const planned = block(1, { date: '2026-11-03' }), reported = session(actualMinutes ? 'partial' : 'skipped')
  if (reported.kind !== 'planned') throw new Error('fixture')
  reported.createdAt = reportNow; reported.updatedAt = reportNow
  reported.planned = { blockId: planned.id, moduleId: planned.moduleId, date: planned.date, startTime: planned.startTime, endTime: planned.endTime, goal: planned.goal, timeZone: 'Europe/Berlin' }
  reported.allocations = actualMinutes ? [allocation(1, { date: '2026-11-03', minutes: actualMinutes })] : []
  const command = { commandId: reported.commandId, expectedRevision: 0, session: reported }
  const applied = applySessionCommand({ sessions: [], receipts: [] }, command, { planningInstant: reportNow }).state
  return { ...emptyActivityDocument(), revision: 1, updatedAt: reportNow, blocks: [planned], sessions: applied.sessions, sessionReceipts: applied.receipts,
    sessionHistory: [{ documentRevision: 1, session: reported }], weeklyGoalSnapshots: [reference(target)] }
}
export function reportInput(actual = 240, target: number | null = 360): WeeklyReportInput {
  return { weekOf: '2026-11-02', timeZone: 'Europe/Berlin', planningInstant: reportNow, document: reportDocument(actual, target), modules: [module(1, { name: 'Heutiger Name' })] }
}
export function nextInput() { return { ...fixture(), planningInstant: reportNow, sessions: [] } }
export async function persistenceFixture() {
  const context = await previewFixture()
  const document = reportDocument()
  context.data.set('focus.demo.learningBlocks', JSON.stringify(document))
  await context.sources.blocks.reload()
  context.storage.setItem.mockClear()
  return { ...context, document, store: context.blockRepository.activityStore, root: context.blockRepository.activityRepository }
}
