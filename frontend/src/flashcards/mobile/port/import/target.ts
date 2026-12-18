import type { DeckCategory } from '../../settings'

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
    `Datei: ${input.filename}`,
    `Gefundene Karten: ${input.found}`,
    `Ziel: ${input.targetName}`,
    `Neue Karten: ${input.newCards}`,
    `Duplikate: ${input.duplicates}`,
  ].join('\n')
}

export function importSuccessMessage(count: number, deckName: string): string {
  const cards = count === 1 ? '1 Karte' : `${count} Karten`
  return `${cards} erfolgreich in den Stapel „${deckName}“ importiert.`
}

export function importPreviewLines(input: {
  found: number
  newCards: number
  duplicates: number
  targetName: string | null
}): string[] {
  const lines = [
    input.found === 1 ? '1 Karte gefunden' : `${input.found} Karten gefunden`,
    input.newCards === 1 ? '1 neue Karte' : `${input.newCards} neue Karten`,
    input.duplicates === 1 ? '1 Duplikat übersprungen' : `${input.duplicates} Duplikate übersprungen`,
  ]

  if (input.targetName) {
    lines.push(`Zielstapel: ${input.targetName}`)
  }

  return lines
}

export function nothingNewToImportMessage(targetName: string): string {
  return `Alle Karten sind im Stapel „${targetName}“ schon vorhanden. Es wird nichts doppelt gespeichert.`
}

export function importActionLabel(confirming: boolean, busy: boolean): string {
  if (busy) {
    return 'Importiert…'
  }

  return confirming ? 'In diesen Stapel importieren' : 'Weiter zur Bestätigung'
}

export function canStartImport(input: {
  busy: boolean
  targetReady: boolean
  hasFile: boolean
  newCards: number
}): boolean {
  return !input.busy && input.targetReady && input.hasFile && input.newCards > 0
}
