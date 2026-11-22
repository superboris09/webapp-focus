import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  DONE_ONLY_TASK,
  MAX_TEXT_LENGTH,
  PATCH_EMPTY,
  TEXT_EMPTY,
  TEXT_TOO_LONG,
  noteFilename,
  parseCreate,
  parsePatch,
  parseThoughtText,
  parseTimestamp,
} from './domain.js'

const NOW = Date.parse('2026-11-18T21:25:00.000Z')

describe('brain dump text', () => {
  it('trims a thought and rejects an empty one', () => {
    assert.deepEqual(parseThoughtText('  call mum  '), { ok: true, text: 'call mum' })
    assert.deepEqual(parseThoughtText('   '), { ok: false, message: TEXT_EMPTY })
    assert.deepEqual(parseThoughtText(12), { ok: false, message: TEXT_EMPTY })
    assert.equal(parseThoughtText('a'.repeat(MAX_TEXT_LENGTH)).ok, true)
    assert.deepEqual(parseThoughtText('a'.repeat(MAX_TEXT_LENGTH + 1)), { ok: false, message: TEXT_TOO_LONG })
    assert.equal(parseThoughtText('🙂'.repeat(MAX_TEXT_LENGTH)).ok, true)
    assert.deepEqual(parseThoughtText('🙂'.repeat(MAX_TEXT_LENGTH + 1)), { ok: false, message: TEXT_TOO_LONG })
  })

  it('names a markdown note from the first line', () => {
    assert.equal(noteFilename('Buy milk'), 'Buy milk.md')
    assert.equal(noteFilename('Buy milk!!!'), 'Buy milk.md')
    assert.equal(noteFilename('Hello\nworld'), 'Hello.md')
    assert.equal(noteFilename('!!!'), 'Thought.md')
    assert.equal(noteFilename('复习笔记'), '复习笔记.md')
  })
})

describe('brain dump requests', () => {
  it('accepts a capture and rejects a done inbox item', () => {
    assert.deepEqual(parseCreate({ text: '  hold this  ' }, NOW), {
      ok: true,
      value: {
        id: null,
        text: 'hold this',
        bucket: 'inbox',
        done: false,
        createdAt: null,
        updatedAt: null,
        discardedFrom: null,
      },
    })
    const rejected = parseCreate({ text: 'hold this', done: true }, NOW)
    assert.equal(rejected.ok, false)
    if (!rejected.ok) assert.equal(rejected.message, DONE_ONLY_TASK)
  })

  it('keeps a discarded thought pointed at the list it left', () => {
    const parsed = parseCreate(
      {
        text: 'later',
        bucket: 'discarded',
        discardedFrom: 'task',
        createdAt: '2026-11-18T21:20:00.000Z',
        id: '00000000-0000-4000-8000-000000000010',
      },
      NOW,
    )
    assert.equal(parsed.ok, true)
    if (parsed.ok) {
      assert.equal(parsed.value.bucket, 'discarded')
      assert.equal(parsed.value.discardedFrom, 'task')
      assert.equal(parsed.value.createdAt, '2026-11-18T21:20:00.000Z')
      assert.equal(parsed.value.id, '00000000-0000-4000-8000-000000000010')
    }
  })

  it('rejects a clock that is too far ahead and an empty update', () => {
    assert.equal(parseTimestamp('2026-11-18T21:20:00.000Z', NOW), '2026-11-18T21:20:00.000Z')
    assert.equal(parseTimestamp('2026-11-18T22:00:00.000Z', NOW), null)
    assert.equal(parseTimestamp('2026-11-18T21:20:00+00:00', NOW), null)
    const patch = parsePatch({})
    assert.equal(patch.ok, false)
    if (!patch.ok) assert.equal(patch.message, PATCH_EMPTY)
    assert.deepEqual(parsePatch({ bucket: 'task', done: true }), {
      ok: true,
      value: { bucket: 'task', done: true },
    })
  })
})
