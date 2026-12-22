import assert from 'node:assert/strict'
import { afterEach, beforeEach, test } from 'vitest'
import { resetLanguageForTests } from '../../../../i18n/language'

beforeEach(() => { resetLanguageForTests('de') })
afterEach(() => { resetLanguageForTests('en') })

import {
  canStartImport,
  emptyImportTarget,
  importActionLabel,
  importConfirmation,
  importPreviewLines,
  importSuccessMessage,
  isTargetReady,
  nothingNewToImportMessage,
  resolvedTargetName,
  suggestedDeckName,
  targetAfterNewFile,
} from './target'

const newestFirst = [
  { id: 9, name: 'ka' },
  { id: 4, name: 'E' },
  { id: 1, name: 'Energie' },
]

test('opening the import never selects a deck, even when one or many exist', () => {
  const target = emptyImportTarget()
  assert.equal(target.status, 'unset')
  assert.equal(isTargetReady(target, newestFirst), false)
  assert.equal(isTargetReady(target, [{ id: 4, name: 'E' }]), false)
  assert.equal(isTargetReady(target, []), false)
  assert.equal(resolvedTargetName(target, newestFirst), null)
  assert.equal(newestFirst[0]?.name, 'ka')
})

test('only an explicit deck or a named new deck can be imported', () => {
  assert.equal(isTargetReady({ status: 'existing', deckId: 9 }, newestFirst), true)
  assert.equal(resolvedTargetName({ status: 'existing', deckId: 1 }, newestFirst), 'Energie')
  assert.equal(isTargetReady({ status: 'existing', deckId: 9 }, [{ id: 4, name: 'E' }]), false)
  assert.equal(isTargetReady({ status: 'new', name: '  ', category: 'universitaet' }, newestFirst), false)
  assert.equal(isTargetReady({ status: 'new', name: 'Türkisch', category: null }, newestFirst), false)
  assert.equal(isTargetReady({ status: 'new', name: 'Türkisch', category: 'sprache' }, newestFirst), true)
  assert.equal(suggestedDeckName('Energie und Klimaschutz.apkg'), 'Energie und Klimaschutz')
  assert.equal(isTargetReady(emptyImportTarget(), newestFirst), false)
})

test('a new file clears the previous target instead of reusing it', () => {
  const previous = { status: 'existing' as const, deckId: 9 }
  const next = targetAfterNewFile()
  assert.equal(previous.deckId, 9)
  assert.equal(next.status, 'unset')
  assert.equal(isTargetReady(next, newestFirst), false)
})

test('the confirmation names the file, the chosen deck and the real counts', () => {
  const text = importConfirmation({
    filename: 'Energie und Klimaschutz.apkg',
    found: 324,
    targetName: 'Energie',
    newCards: 300,
    duplicates: 24,
  })
  assert.equal(text.includes('Datei: Energie und Klimaschutz.apkg'), true)
  assert.equal(text.includes('Gefundene Karten: 324'), true)
  assert.equal(text.includes('Ziel: Energie'), true)
  assert.equal(text.includes('Neue Karten: 300'), true)
  assert.equal(text.includes('Duplikate: 24'), true)
  assert.equal(
    importSuccessMessage(324, 'Energie und Klimaschutz'),
    '324 Karten erfolgreich in den Stapel „Energie und Klimaschutz“ importiert.'
  )
  assert.equal(importSuccessMessage(1, 'E'), '1 Karte erfolgreich in den Stapel „E“ importiert.')
})

test('the preview counts found cards, new cards, skipped duplicates and the chosen deck', () => {
  assert.deepEqual(
    importPreviewLines({ found: 100, newCards: 80, duplicates: 20, targetName: 'Türkisch B2' }),
    ['100 Karten gefunden', '80 neue Karten', '20 Duplikate übersprungen', 'Zielstapel: Türkisch B2']
  )
  assert.equal(
    nothingNewToImportMessage('Türkisch B2'),
    'Alle Karten sind im Stapel „Türkisch B2“ schon vorhanden. Es wird nichts doppelt gespeichert.'
  )
  assert.equal(canStartImport({ busy: false, targetReady: true, hasFile: true, newCards: 0 }), false)
  assert.equal(canStartImport({ busy: false, targetReady: true, hasFile: true, newCards: 80 }), true)
  assert.equal(importActionLabel(false, false), 'Weiter zur Bestätigung')
  assert.equal(importActionLabel(true, false), 'In diesen Stapel importieren')
})
