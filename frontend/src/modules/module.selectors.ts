import type { StudyModule } from './module.types.ts'

export type UpcomingExam = { module: StudyModule; examDate: string; daysRemaining: number }

/** Extract the local calendar day first; calculate distances between UTC day ordinals,
 * never between local midnights (which may be 23 or 25 hours apart).
 */
export function localCalendarDate(now: Date): string {
  return `${String(now.getFullYear()).padStart(4, '0')}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

export function upcomingExams(modules: readonly StudyModule[], now = new Date()): UpcomingExam[] {
  const today = localCalendarDate(now)
  const dayNumber = (date: string) => Date.parse(`${date}T00:00:00.000Z`) / 86_400_000
  return modules.flatMap(module => module.examDate !== null && module.examDate >= today
    ? [{ module, examDate: module.examDate, daysRemaining: dayNumber(module.examDate) - dayNumber(today) }]
    : []).sort((a, b) => a.examDate.localeCompare(b.examDate) || a.module.name.localeCompare(b.module.name, 'de'))
}
