import type { PlanningInput } from './types'
import type { LearningBlock } from '../../learning-blocks/types'
import type { StudyModule } from '../../../modules/module.types'

export const id = (number: number) => `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`
export const timestamp = '2026-11-01T00:00:00.000Z'
export function module(number = 1, patch: Partial<StudyModule> = {}): StudyModule {
  return { id: id(number), name: `Modul ${number}`, examDate: '2026-12-01', creditPoints: 5, examAttempt: 1,
    difficulty: 'medium', createdAt: timestamp, updatedAt: timestamp, ...patch }
}
export function block(number = 1, patch: Partial<Extract<LearningBlock, { source: 'manual' }>> = {}): LearningBlock {
  return { id: id(100 + number), moduleId: id(1), date: '2026-11-09', startTime: '09:00', endTime: '10:00',
    goal: 'Manuell erhalten', createdAt: timestamp, updatedAt: timestamp, source: 'manual', ...patch }
}
/** Mutable fixture builder; public engine input itself permits deeply readonly caller data. */
export function fixture() {
  return {
    weekOf: '2026-11-09', planningInstant: '2026-11-09T07:00:00.000Z',
    settings: {
      profile: {
        timeZone: 'Europe/Berlin', days: Array.from({ length: 7 }, (_, index) => ({ weekday: (index + 1) as 1 | 2 | 3 | 4 | 5 | 6 | 7,
          allowedWindows: index < 5 ? [{ startTime: '09:00', endTime: '17:00' }] : [], preferredWindows: [], maxSelfStudyMinutes: index < 5 ? 240 : 0 })),
        maxWeeklySelfStudyMinutes: 1200, maxModulesPerDay: 2, preferredBlockMinutes: 60, minimumBlockMinutes: 25, minimumBreakMinutes: 10,
      }, commitments: [] as import('../types').FixedCommitment[], commitmentExceptions: [] as import('../types').CommitmentException[],
      absences: [] as import('../types').Absence[], dayOverrides: [] as import('../types').DayOverride[],
      moduleDemands: [{ moduleId: id(1), remainingMinutes: null as number | null, weeklyTargetMinutes: 120 as number | null,
        progressPercent: null as number | null, estimateSource: null as 'user' | 'derived' | null, estimateUpdatedAt: null as string | null }],
    }, modules: [module()], existingBlocks: [] as LearningBlock[],
  } satisfies PlanningInput
}
