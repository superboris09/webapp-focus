import type { FixedCommitment, PlanningSettings, WeeklyProfile } from './types.ts'
import { emptyPlanningSettings } from './types.ts'

export const moduleId = '00000000-0000-4000-8000-000000000001'
export const commitmentId = '00000000-0000-4000-8000-000000000002'
export const exceptionId = '00000000-0000-4000-8000-000000000003'
export const absenceId = '00000000-0000-4000-8000-000000000004'
export const timestamp = '2026-11-11T12:00:00.000Z'
export const window = { startTime: '09:00', endTime: '12:00' }

export function profile(): WeeklyProfile {
  return {
    timeZone: 'Europe/Berlin',
    days: Array.from({ length: 7 }, (_, i) => ({ weekday: (i + 1) as 1 | 2 | 3 | 4 | 5 | 6 | 7,
      allowedWindows: i < 5 ? [{ ...window }, { startTime: '14:00', endTime: '18:00' }] : [],
      preferredWindows: i < 5 ? [{ startTime: '10:00', endTime: '11:00' }] : [],
      maxSelfStudyMinutes: i < 5 ? 180 : 0 })),
    maxWeeklySelfStudyMinutes: 900, maxModulesPerDay: 2,
    preferredBlockMinutes: 60, minimumBlockMinutes: 25, minimumBreakMinutes: 10,
  }
}

export function commitment(): FixedCommitment {
  return { id: commitmentId, title: 'Vorlesung', category: 'lecture', moduleId,
    startTime: '08:00', endTime: '10:00',
    schedule: { kind: 'weekly', weekdays: [3], validFrom: '2026-10-01', validUntil: '2027-02-28' } }
}

export function settings(): PlanningSettings {
  return {
    ...emptyPlanningSettings(), profile: profile(), commitments: [commitment()],
    commitmentExceptions: [{ id: exceptionId, commitmentId, occurrenceDate: '2026-11-11', kind: 'cancel' }],
    absences: [{ id: absenceId, title: 'Urlaub', startDate: '2026-12-24', endDate: '2027-01-03', window: null }],
    dayOverrides: [{ date: '2026-12-28', allowedWindows: [{ ...window }], preferredWindows: [], maxSelfStudyMinutes: 120 }],
    moduleDemands: [{ moduleId, remainingMinutes: null, weeklyTargetMinutes: 180, progressPercent: null,
      estimateSource: null, estimateUpdatedAt: null }],
  }
}

export function memoryStorage() {
  const data = new Map<string, string>([
    ['focus.demo.modules', 'unveränderte Moduldaten'],
    ['focus.demo.learningBlocks', 'unveränderte Lernblöcke'],
  ])
  let failReads = false
  let failWrites = false
  let writes = 0
  return {
    data,
    get writes() { return writes },
    failReads(value: boolean) { failReads = value },
    failWrites(value: boolean) { failWrites = value },
    storage: {
      getItem(key: string) { if (failReads) throw new Error('SecurityError'); return data.get(key) ?? null },
      setItem(key: string, value: string) {
        if (failWrites) throw new Error('QuotaExceededError')
        writes++
        data.set(key, value)
      },
    },
  }
}
