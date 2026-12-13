import assert from 'node:assert/strict'
import { test } from 'vitest'

import { applyRating, createNewSnapshot } from '../../learning/scheduler'
import { canUseVocabularyMode, gradeAnswer, type VocabGrade } from './answer'

function grade(input: string, back: string): VocabGrade {
  const result = gradeAnswer(input, back)

  assert.equal(result.status, 'graded')

  if (result.status !== 'graded') {
    throw new Error('expected a grade')
  }

  return result.grade
}

test('a matching translation is correct', () => {
  assert.equal(grade('Unentschlossenheit', 'Unentschlossenheit'), 'correct')
})

test('case differences are ignored', () => {
  assert.equal(grade('unentschlossenheit', 'Unentschlossenheit'), 'correct')
  assert.equal(grade('UNENTSCHLOSSENHEIT', 'Unentschlossenheit'), 'correct')
})

test('extra whitespace is trimmed and repeated spaces count as one', () => {
  assert.equal(grade('  unentschlossenheit  ', 'Unentschlossenheit'), 'correct')
  assert.equal(grade('new   york', 'New York'), 'correct')
  assert.equal(grade('new\tyork', 'New York'), 'correct')
  assert.equal(grade('unentschlossen heit', 'Unentschlossenheit'), 'close')
})

test('semicolon-separated synonyms are accepted without rewriting the card', () => {
  const back = 'Selbstvertrauen; Selbstbewusstsein'

  assert.equal(grade('selbstvertrauen', back), 'correct')
  assert.equal(grade('  Selbstbewusstsein  ', back), 'correct')
  assert.equal(grade('Mut', back), 'incorrect')
  assert.equal(back, 'Selbstvertrauen; Selbstbewusstsein')
})

test('a small typo is close and not fully correct', () => {
  assert.equal(grade('Unentschlossenhait', 'Unentschlossenheit'), 'close')
  assert.equal(grade('Unentschlossenhiet', 'Unentschlossenheit'), 'close')
  assert.equal(grade('Unentschlossenhait', 'Unentschlossenheit') === 'correct', false)
  assert.equal(grade('Haut', 'Haus'), 'incorrect')
  assert.equal(grade('Aute', 'Auto'), 'incorrect')
  assert.equal(grade('Katzen', 'Katze'), 'incorrect')
})

test('a different answer is incorrect', () => {
  assert.equal(grade('Haus', 'Unentschlossenheit'), 'incorrect')
})

test('an empty answer is not graded', () => {
  assert.deepEqual(gradeAnswer('   ', 'Unentschlossenheit'), { status: 'empty' })
  assert.deepEqual(gradeAnswer('', 'Unentschlossenheit'), { status: 'empty' })
})

test('Turkish letters stay distinct and match their own case', () => {
  assert.equal(grade('kararsızlık', 'Kararsızlık'), 'correct')
  assert.equal(grade('KARARSIZLIK', 'Kararsızlık'), 'correct')
  assert.equal(grade('istanbul', 'İstanbul'), 'correct')
  assert.equal(grade('İSTANBUL', 'İstanbul'), 'correct')
  assert.equal(grade('ğüşıöç', 'ĞÜŞIÖÇ'), 'correct')
  assert.equal(grade('kararsizlik', 'Kararsızlık'), 'incorrect')
  assert.equal(grade('isi', 'ısı'), 'incorrect')
  assert.equal(grade('ısı', 'ısı'), 'correct')
  assert.equal(grade('ISI', 'ısı'), 'correct')
  assert.equal(grade('seker', 'şeker'), 'incorrect')
  assert.equal(grade('şeker', 'şeker'), 'correct')
  assert.equal(grade('ıstanbul', 'İstanbul'), 'close')
  assert.equal(grade('ıstanbul', 'İstanbul') === 'correct', false)
  assert.equal(grade('unentschlossenheıt', 'Unentschlossenheit'), 'close')
})

test('image and complex HTML cards fall back instead of being graded', () => {
  const image = { front: 'Baum', back: '<img src="baum.jpg">', images: [] as unknown[] }
  const list = { front: 'Baum', back: '<ul><li>Ast</li></ul>', images: [] as unknown[] }
  const table = { front: 'Baum', back: '<table><tr><td>Ast</td></tr></table>', images: [] as unknown[] }
  const attached = { front: 'Baum', back: 'Ast', images: [{ side: 'back' }] }
  const plain = { front: 'Kararsızlık', back: 'Unentschlossenheit', images: [] as unknown[] }
  const formatted = { front: '<b>Kararsızlık</b>', back: '<b>Unentschlossenheit</b>', images: [] as unknown[] }

  assert.equal(canUseVocabularyMode('sprache', image), false)
  assert.equal(canUseVocabularyMode('sprache', list), false)
  assert.equal(canUseVocabularyMode('sprache', table), false)
  assert.equal(canUseVocabularyMode('sprache', attached), false)
  assert.equal(canUseVocabularyMode('sprache', plain), true)
  assert.equal(canUseVocabularyMode('universitaet', plain), false)
  assert.equal(canUseVocabularyMode('sprache', formatted), true)
  assert.equal(grade('unentschlossenheit', formatted.back), 'correct')
  assert.doesNotThrow(() => gradeAnswer('Ast', table.back))
  assert.deepEqual(gradeAnswer('Ast', table.back), { status: 'ungradable' })
  assert.doesNotThrow(() => gradeAnswer('Ast', '<script>alert(1)</script>'))
})

test('vocabulary grading does not change an FSRS schedule', () => {
  const now = new Date('2026-03-01T08:00:00.000Z')
  const before = createNewSnapshot(now)
  const snapshot = { ...before }
  const result = gradeAnswer('falsch', 'Unentschlossenheit')

  assert.equal(result.status, 'graded')

  if (result.status === 'graded') {
    assert.equal(result.grade, 'incorrect')
    assert.equal('rating' in result, false)
  }

  assert.deepEqual(snapshot, before)

  const rated = applyRating(snapshot, 3, new Date('2026-03-02T08:00:00.000Z'))

  assert.equal(snapshot.reps, before.reps)
  assert.equal(snapshot.dueAt, before.dueAt)
  assert.equal(snapshot.state, before.state)
  assert.equal(rated.reps, before.reps + 1)
  assert.equal(rated.dueAt === before.dueAt, false)
})
