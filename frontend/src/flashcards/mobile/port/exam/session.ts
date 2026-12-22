import { t } from '../../../../i18n/translate'

export const EXAM_COUNTS = [5, 10, 20] as const

export type ExamCount = (typeof EXAM_COUNTS)[number] | 'all'

export const EXAM_MINUTES = [5, 10, 15, 30] as const

export type ExamGrade = 'correct' | 'partial' | 'wrong'

export function examGradeLabel(grade: ExamGrade): string {
  return t(`flashcards.exam.${grade}`)
}

export const EXAM_GRADE_LABEL: Record<ExamGrade, string> = {
  get correct() { return examGradeLabel('correct') },
  get partial() { return examGradeLabel('partial') },
  get wrong() { return examGradeLabel('wrong') },
}

export type ExamSummary = {
  correct: number
  partial: number
  wrong: number
  unanswered: number
  ungraded: number
}

export function examQuestionCount(available: number, choice: ExamCount): number {
  if (available <= 0) {
    return 0
  }

  if (choice === 'all') {
    return available
  }

  return Math.min(choice, available)
}

export function selectExamQuestions<T extends { id: number }>(
  cards: readonly T[],
  choice: ExamCount,
  random: () => number = Math.random
): T[] {
  const unique: T[] = []
  const seen = new Set<number>()

  for (const card of cards) {
    if (seen.has(card.id)) {
      continue
    }

    seen.add(card.id)
    unique.push(card)
  }

  const shuffled = unique.slice()

  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1))
    const current = shuffled[index]!
    shuffled[index] = shuffled[swap]!
    shuffled[swap] = current
  }

  return shuffled.slice(0, examQuestionCount(unique.length, choice))
}

export function isExamAnswered(text: string): boolean {
  return text.trim().length > 0
}

export function summarizeExam(responses: readonly { text: string; grade: ExamGrade | null }[]): ExamSummary {
  const summary: ExamSummary = { correct: 0, partial: 0, wrong: 0, unanswered: 0, ungraded: 0 }

  for (const response of responses) {
    if (!isExamAnswered(response.text)) {
      summary.unanswered += 1
      continue
    }

    if (response.grade === 'correct') {
      summary.correct += 1
    } else if (response.grade === 'partial') {
      summary.partial += 1
    } else if (response.grade === 'wrong') {
      summary.wrong += 1
    } else {
      summary.ungraded += 1
    }
  }

  return summary
}

export function examReviewRows<T extends { id: number }>(
  questions: readonly T[],
  responses: readonly { text: string; grade: ExamGrade | null }[]
): { id: number; text: string; grade: ExamGrade | null; answered: boolean }[] {
  return questions.map((question, index) => {
    const text = responses[index]?.text ?? ''
    const answered = isExamAnswered(text)

    return {
      id: question.id,
      text,
      grade: answered ? (responses[index]?.grade ?? null) : null,
      answered,
    }
  })
}

export function formatExamClock(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000))
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60

  return `${minutes}:${String(seconds).padStart(2, '0')}`
}
