import assert from 'node:assert/strict'
import { test } from 'vitest'

import { imageFingerprint, isDuplicateCard, rememberCard, selectNewCards } from './duplicates'
import { analyzeImport, normalizeCardKey } from './analyze'
import { readDelimitedTable } from './delimited'

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

test('whitespace, unicode and Turkish letters keep distinct answers apart', () => {
  assert.equal(normalizeCardKey('  Özgüven  ', '  Selbstvertrauen  '), normalizeCardKey('Özgüven', 'Selbstvertrauen'))
  assert.equal(normalizeCardKey('Selbst   vertrauen', 'Mut'), normalizeCardKey('Selbst vertrauen', 'Mut'))
  assert.equal(normalizeCardKey('Kararsızlık', 'Unentschlossenheit'), normalizeCardKey('kararsızlık', 'Unentschlossenheit'))
  assert.equal(normalizeCardKey('İstanbul', 'Stadt'), normalizeCardKey('istanbul', 'Stadt'))
  assert.equal(normalizeCardKey('ğıüşöç', 'ĞÜŞİÖÇ') === normalizeCardKey('gusioc', 'GUSIOC'), false)
  assert.equal(normalizeCardKey('ısı', 'Wärme') === normalizeCardKey('isi', 'Wärme'), false)
  assert.equal(
    normalizeCardKey('Özgüven', 'Selbstvertrauen') ===
      normalizeCardKey('Özgüven', 'Selbstvertrauen; Selbstbewusstsein'),
    false
  )
})

test('safe formatting matches visible text, while images and unknown HTML stay distinct', () => {
  assert.equal(normalizeCardKey('<div>Özgüven</div>', '<b>Selbstvertrauen</b>'), normalizeCardKey('Özgüven', 'Selbstvertrauen'))
  assert.equal(
    normalizeCardKey('<img src="haus.jpg">Özgüven', 'Selbstvertrauen') === normalizeCardKey('Özgüven', 'Selbstvertrauen'),
    false
  )
  const table = '<table><tr><td>Özgüven</td></tr></table>'
  assert.equal(normalizeCardKey(table, 'Selbstvertrauen') === normalizeCardKey('Özgüven', 'Selbstvertrauen'), false)
  assert.equal(normalizeCardKey(table, 'Selbstvertrauen'), normalizeCardKey(table, 'Selbstvertrauen'))
})

test('the same image bytes match after a renamed Anki path and are not copied as a new card', () => {
  const fingerprint = imageFingerprint(PNG)
  assert.ok(fingerprint)
  const original = {
    front: '<img src="haus.jpg">Özgüven',
    back: 'Selbstvertrauen',
    images: [{ side: 'front' as const, name: 'haus.jpg', fingerprint }],
  }
  const renamed = {
    front: '<img src="haus-neu.jpg">Özgüven',
    back: 'Selbstvertrauen',
    images: [{ side: 'front' as const, name: 'haus-neu.jpg', fingerprint }],
  }
  const seen = new Set<string>()
  rememberCard(original, seen)
  assert.equal(isDuplicateCard(renamed, seen), true)
  assert.equal(isDuplicateCard({ front: 'Özgüven', back: 'Selbstvertrauen' }, seen), false)
  const selected = selectNewCards([original, renamed, { front: 'Özgüven', back: 'Mut' }], seen)
  assert.equal(selected.duplicates, 2)
  assert.equal(selected.cards.length, 1)
  assert.equal(selected.cards[0]?.back, 'Mut')
})

test('a csv preview counts file duplicates separately from the selected deck', () => {
  const table = readDelimitedTable(
    'Özgüven,Selbstvertrauen\nÖzgüven,Selbstvertrauen\nÖzgüven,Selbstvertrauen; Selbstbewusstsein\n',
    'karten.csv'
  )
  const preview = analyzeImport(table.table!, 0, 1, new Set([normalizeCardKey('Özgüven', 'Selbstvertrauen')]))
  assert.equal(preview.found, 3)
  assert.equal(preview.valid, 1)
  assert.equal(preview.duplicatesInFile, 1)
  assert.equal(preview.duplicatesInDeck, 1)
  assert.equal(preview.cardsToInsert[0]?.back, 'Selbstvertrauen; Selbstbewusstsein')
})
