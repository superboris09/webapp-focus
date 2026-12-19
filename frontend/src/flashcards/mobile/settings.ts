// Schema-only extract from lernkarten-app/src/planning/plan.ts and db/{cards,decks}.ts.
// No defaults, planning logic or scheduler is executed in Focus.
export type DeckCategory = 'sprache' | 'universitaet'
export const MAX_CARD_SIDE_LENGTH = 10000
export const MAX_EXAM_NAME_LENGTH = 120
export type ExamAttempt = 1 | 2 | 3
export type PersonalDifficulty = 'leicht' | 'mittel' | 'schwer'
export const isExamAttempt = (value: number): value is ExamAttempt => [1, 2, 3].includes(value)
export const isPersonalDifficulty = (value: string): value is PersonalDifficulty => ['leicht', 'mittel', 'schwer'].includes(value)
export type DeckSettings = {
  deckId: number
  newCardsPerDay: number
  extraNewToday: number
  extraDayStart: number | null
  uniEnabled: boolean
  examName: string
  examAt: number | null
  creditPoints: number | null
  examAttempt: ExamAttempt | null
  personalDifficulty: PersonalDifficulty | null
  introduceBy: number | null
  studyWeekdays: number[]
  minutesPerStudyDay: number | null
  dailyGoalOverride: number | null
}
