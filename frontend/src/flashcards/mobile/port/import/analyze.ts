import { MAX_CARD_SIDE_LENGTH } from '../../settings'
import type { DelimitedTable } from './delimited'
import { duplicateIdentity, isDuplicateCard, rememberCard } from './duplicates'

export type ImportIssue = {
  line: number
  reason: string
}

export type ImportPreview = {
  found: number
  valid: number
  duplicatesInFile: number
  duplicatesInDeck: number
  invalid: number
  examples: { front: string; back: string }[]
  issues: ImportIssue[]
  cardsToInsert: { front: string; back: string }[]
}

export function normalizeCardKey(front: string, back: string): string {
  return duplicateIdentity({ front, back }).canonical
}

export function analyzeImport(
  table: DelimitedTable,
  frontIndex: number,
  backIndex: number,
  existingKeys: ReadonlySet<string>
): ImportPreview {
  const seen = new Set<string>()
  const issues: ImportIssue[] = []
  const cardsToInsert: { front: string; back: string }[] = []
  const examples: { front: string; back: string }[] = []
  let duplicatesInFile = 0
  let duplicatesInDeck = 0
  let invalid = 0

  for (const record of table.records) {
    const front = (record.cells[frontIndex] ?? '').trim()
    const back = (record.cells[backIndex] ?? '').trim()

    if (front.length === 0 && back.length === 0) {
      invalid += 1
      issues.push({ line: record.line, reason: 'Vorderseite und Rückseite sind leer.' })
      continue
    }

    if (front.length === 0) {
      invalid += 1
      issues.push({ line: record.line, reason: 'Die Vorderseite ist leer.' })
      continue
    }

    if (back.length === 0) {
      invalid += 1
      issues.push({ line: record.line, reason: 'Die Rückseite ist leer.' })
      continue
    }

    if (front.length > MAX_CARD_SIDE_LENGTH || back.length > MAX_CARD_SIDE_LENGTH) {
      invalid += 1
      issues.push({
        line: record.line,
        reason: `Eine Seite ist länger als ${MAX_CARD_SIDE_LENGTH} Zeichen.`,
      })
      continue
    }

    const card = { front, back }

    if (isDuplicateCard(card, seen)) {
      duplicatesInFile += 1
      issues.push({ line: record.line, reason: 'Dieselbe Karte kommt in der Datei schon vor.' })
      continue
    }

    rememberCard(card, seen)

    if (isDuplicateCard(card, existingKeys)) {
      duplicatesInDeck += 1
      issues.push({ line: record.line, reason: 'Diese Karte ist im Zielstapel schon vorhanden.' })
      continue
    }

    cardsToInsert.push({ front, back })

    if (examples.length < 3) {
      examples.push({ front, back })
    }
  }

  return {
    found: table.records.length,
    valid: cardsToInsert.length,
    duplicatesInFile,
    duplicatesInDeck,
    invalid,
    examples,
    issues,
    cardsToInsert,
  }
}
