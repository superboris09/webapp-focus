import type { DeckCategory } from '../../settings'
import { t } from '../../../../i18n/translate'

export type DeckChoice = { id: number; name: string }

export type ImportTarget =
  | { status: 'unset' }
  | { status: 'existing'; deckId: number }
  | { status: 'new'; name: string; category: DeckCategory | null }

export function emptyImportTarget(): ImportTarget {
  return { status: 'unset' }
}

export function targetAfterNewFile(): ImportTarget {
  return { status: 'unset' }
}

export function suggestedDeckName(filename: string): string {
  const base = filename.replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '').trim()
  return base.slice(0, 80)
}

export function isTargetReady(target: ImportTarget, decks: DeckChoice[]): boolean {
  if (target.status === 'existing') {
    return decks.some((deck) => deck.id === target.deckId)
  }

  if (target.status === 'new') {
    return target.name.trim().length > 0 && (target.category === 'sprache' || target.category === 'universitaet')
  }

  return false
}

export function resolvedTargetName(target: ImportTarget, decks: DeckChoice[]): string | null {
  if (!isTargetReady(target, decks)) {
    return null
  }

  if (target.status === 'existing') {
    return decks.find((deck) => deck.id === target.deckId)?.name ?? null
  }

  if (target.status === 'new') {
    return target.name.trim()
  }

  return null
}

export function importConfirmation(input: {
  filename: string
  found: number
  targetName: string
  newCards: number
  duplicates: number
}): string {
  return [
    t('flashcards.importFlow.file', { filename: input.filename }),
    t('flashcards.importFlow.found', { count: input.found }),
    t('flashcards.importFlow.target', { name: input.targetName }),
    t('flashcards.importFlow.newCards', { count: input.newCards }),
    t('flashcards.importFlow.duplicates', { count: input.duplicates }),
  ].join('\n')
}

export function importSuccessMessage(count: number, deckName: string): string {
  return count === 1
    ? t('flashcards.importFlow.successOne', { name: deckName })
    : t('flashcards.importFlow.successOther', { count, name: deckName })
}

export function importPreviewLines(input: {
  found: number
  newCards: number
  duplicates: number
  targetName: string | null
}): string[] {
  const lines = [
    input.found === 1 ? t('flashcards.importFlow.foundOne') : t('flashcards.importFlow.foundOther', { count: input.found }),
    input.newCards === 1 ? t('flashcards.importFlow.newOne') : t('flashcards.importFlow.newOther', { count: input.newCards }),
    input.duplicates === 1 ? t('flashcards.importFlow.skippedOne') : t('flashcards.importFlow.skippedOther', { count: input.duplicates }),
  ]

  if (input.targetName) {
    lines.push(t('flashcards.importFlow.targetDeck', { name: input.targetName }))
  }

  return lines
}

export function nothingNewToImportMessage(targetName: string): string {
  return t('flashcards.importFlow.nothingNew', { name: targetName })
}

export function importActionLabel(confirming: boolean, busy: boolean): string {
  if (busy) {
    return t('flashcards.importFlow.importing')
  }

  return confirming ? t('flashcards.importFlow.importInto') : t('flashcards.importFlow.continueConfirm')
}

export function canStartImport(input: {
  busy: boolean
  targetReady: boolean
  hasFile: boolean
  newCards: number
}): boolean {
  return !input.busy && input.targetReady && input.hasFile && input.newCards > 0
}
