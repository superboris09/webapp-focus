import { parseCardHtml } from '../../html'
import { t } from '../../../../i18n/translate'

export type VocabGrade = 'correct' | 'close' | 'incorrect'

export type VocabCheck =
  | { status: 'empty' }
  | { status: 'ungradable' }
  | { status: 'graded'; grade: VocabGrade }

export function vocabGradeLabel(grade: VocabGrade): string {
  return t(`flashcards.vocab.${grade}`)
}

export const VOCAB_GRADE_LABEL: Record<VocabGrade, string> = {
  get correct() { return vocabGradeLabel('correct') },
  get close() { return vocabGradeLabel('close') },
  get incorrect() { return vocabGradeLabel('incorrect') },
}

const TURKISH_LETTER = /[ğĞşŞıİçÇ]/u

type Folded = {
  standard: string
  turkish: string
}

/**
 * Language decks with a single plain prompt and answer use typed checking.
 * Images, lists and unsupported HTML stay on the existing reveal flow.
 */
export function canUseVocabularyMode(
  category: string | null | undefined,
  card: { front: string; back: string; images: readonly unknown[] }
): boolean {
  return category === 'sprache' && vocabularyTask(card) !== null
}

export function vocabularyTask(card: {
  front: string
  back: string
  images: readonly unknown[]
}): { prompt: string } | null {
  if (card.images.length > 0) {
    return null
  }

  const prompt = plainSide(card.front)
  const back = plainSide(card.back)

  if (prompt === null || back === null || splitSynonyms(back).length === 0) {
    return null
  }

  return { prompt }
}

/**
 * Grades a typed translation. Does not read or write schedules.
 * Semicolons in the stored back separate accepted answers.
 */
export function gradeAnswer(input: string, back: string): VocabCheck {
  const typed = folds(input)

  if (typed.standard.length === 0) {
    return { status: 'empty' }
  }

  const expectedText = plainSide(back)

  if (expectedText === null) {
    return { status: 'ungradable' }
  }

  const synonyms = splitSynonyms(expectedText)

  if (synonyms.length === 0) {
    return { status: 'ungradable' }
  }

  if (synonyms.some((synonym) => answersMatch(typed, folds(synonym), synonym))) {
    return { status: 'graded', grade: 'correct' }
  }

  let best = 2

  for (const synonym of synonyms) {
    const expected = folds(synonym)

    if (typoAllowance(expected.standard.length) < 1) {
      continue
    }

    const distance = foldedDistance(typed, expected, synonym, 1)

    if (distance < best) {
      best = distance
    }
  }

  if (best === 1) {
    return { status: 'graded', grade: 'close' }
  }

  return { status: 'graded', grade: 'incorrect' }
}

function splitSynonyms(answer: string): string[] {
  return answer
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
}

function plainSide(value: string): string | null {
  let parsed: ReturnType<typeof parseCardHtml>

  try {
    parsed = parseCardHtml(value)
  } catch {
    return null
  }

  if (!parsed.ok || parsed.images.length > 0) {
    return null
  }

  if (parsed.blocks.length !== 1 || parsed.blocks[0]?.type !== 'paragraph') {
    return null
  }

  if (parsed.text.length === 0 || /[\n\r]/.test(parsed.text)) {
    return null
  }

  return parsed.text
}

function answersMatch(typed: Folded, expected: Folded, rawExpected: string): boolean {
  if (typed.standard === expected.standard) {
    return true
  }

  return hasTurkishLetter(rawExpected) && typed.turkish === expected.turkish
}

function foldedDistance(typed: Folded, expected: Folded, rawExpected: string, limit: number): number {
  let best = editDistance(typed.standard, expected.standard, limit)

  if (hasTurkishLetter(rawExpected)) {
    best = Math.min(best, editDistance(typed.turkish, expected.turkish, limit))
  }

  return best
}

function hasTurkishLetter(value: string): boolean {
  return TURKISH_LETTER.test(value)
}

/**
 * One edit is only "almost" for longer answers, so short distinct words stay wrong.
 */
function typoAllowance(expectedLength: number): number {
  return expectedLength >= 8 ? 1 : 0
}

function folds(value: string): Folded {
  const cleaned = value.normalize('NFC').replace(/[\u200B\u200C\u200D\uFEFF]/g, '')

  return {
    standard: collapse(standardCase(cleaned)),
    turkish: collapse(cleaned.toLocaleLowerCase('tr').normalize('NFC').replace(/\u0307/g, '')),
  }
}

/**
 * ASCII I follows German casing (I → i). Dotless ı stays ı.
 * İ is the capital of i and must not become i plus a combining dot.
 * Turkish uppercase of a stored word that already contains ı, ğ, ş or ç
 * is compared with Turkish casing as well.
 */
function standardCase(value: string): string {
  return value
    .replace(/\u0130/g, 'i')
    .replace(/\u0049/g, 'i')
    .toLowerCase()
    .normalize('NFC')
    .replace(/\u0307/g, '')
}

function collapse(value: string): string {
  return value.trim().replace(/\s+/gu, ' ')
}

function editDistance(left: string, right: string, limit: number): number {
  const a = Array.from(left)
  const b = Array.from(right)
  const n = a.length
  const m = b.length

  if (Math.abs(n - m) > limit) {
    return limit + 1
  }

  if (n === 0 || m === 0) {
    return Math.max(n, m)
  }

  const previousPrevious = new Array<number>(m + 1).fill(0)
  const previous = new Array<number>(m + 1)
  const current = new Array<number>(m + 1)

  for (let column = 0; column <= m; column += 1) {
    previous[column] = column
  }

  for (let row = 1; row <= n; row += 1) {
    current[0] = row
    let rowMin = current[0]

    for (let column = 1; column <= m; column += 1) {
      const substitution = a[row - 1] === b[column - 1] ? 0 : 1
      let best = Math.min(
        current[column - 1] + 1,
        previous[column] + 1,
        previous[column - 1] + substitution
      )

      if (
        row > 1 &&
        column > 1 &&
        a[row - 1] === b[column - 2] &&
        a[row - 2] === b[column - 1]
      ) {
        best = Math.min(best, previousPrevious[column - 2] + 1)
      }

      current[column] = best

      if (best < rowMin) {
        rowMin = best
      }
    }

    if (rowMin > limit) {
      return limit + 1
    }

    for (let column = 0; column <= m; column += 1) {
      previousPrevious[column] = previous[column] ?? 0
      previous[column] = current[column] ?? 0
    }
  }

  return previous[m] ?? limit + 1
}
