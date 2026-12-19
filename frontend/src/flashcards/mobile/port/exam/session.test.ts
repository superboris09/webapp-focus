import assert from 'node:assert/strict'
import { test } from 'vitest'

import {
  examQuestionCount,
  examReviewRows,
  formatExamClock,
  selectExamQuestions,
  summarizeExam,
} from './session'

test('an exam uses each card once and never asks for more cards than exist', () => {
  const cards = [
    { id: 3, front: 'A' },
    { id: 3, front: 'A Kopie' },
    { id: 1, front: 'B' },
    { id: 2, front: 'C' },
  ]
  const before = cards.map((card) => card.front)
  let step = 0
  const selected = selectExamQuestions(cards, 10, () => {
    step += 1
    return step % 2 === 0 ? 0 : 0.9
  })

  assert.deepEqual(
    cards.map((card) => card.front),
    before
  )
  assert.equal(selected.length, 3)
  assert.equal(new Set(selected.map((card) => card.id)).size, 3)
  assert.equal(examQuestionCount(0, 5), 0)
  assert.equal(examQuestionCount(4, 10), 4)
  assert.equal(examQuestionCount(12, 'all'), 12)
  assert.equal(selectExamQuestions(cards, 'all').length, 3)
})

test('exam results count self grades and leave unanswered cards separate', () => {
  const summary = summarizeExam([
    { text: 'meine Antwort', grade: 'correct' },
    { text: 'teilweise', grade: 'partial' },
    { text: 'falsch', grade: 'wrong' },
    { text: '   ', grade: 'wrong' },
    { text: '', grade: null },
  ])

  assert.deepEqual(summary, { correct: 1, partial: 1, wrong: 1, unanswered: 2, ungraded: 0 })
  const questions = [{ id: 4 }, { id: 8 }, { id: 9 }]
  const rows = examReviewRows(questions, [
    { text: 'a', grade: 'wrong' },
    { text: ' ', grade: null },
    { text: 'c', grade: null },
  ])
  assert.equal(rows.length, questions.length)
  assert.deepEqual(
    rows.map((row) => row.id),
    [4, 8, 9]
  )
  assert.equal(new Set(rows.map((row) => row.id)).size, rows.length)
  assert.equal(rows[1]?.answered, false)
  assert.equal(rows[2]?.answered, true)

  const corrected = summarizeExam([
    { text: 'a', grade: 'wrong' },
    { text: 'b', grade: 'correct' },
  ])
  const again = summarizeExam([
    { text: 'a', grade: 'partial' },
    { text: 'b', grade: 'correct' },
  ])
  assert.equal(corrected.wrong, 1)
  assert.equal(again.wrong, 0)
  assert.equal(again.partial, 1)
  assert.equal(again.correct, 1)
  assert.equal(formatExamClock(65_000), '1:05')
  assert.equal(formatExamClock(0), '0:00')
  assert.equal(formatExamClock(-20), '0:00')
})
