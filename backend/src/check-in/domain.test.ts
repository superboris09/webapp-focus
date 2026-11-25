import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  ENERGY_REQUIRED,
  MAX_NOTE_LENGTH,
  MOOD_INVALID,
  NOTE_INVALID,
  NOTE_TOO_LONG,
  parseNote,
  parseSave,
} from './domain.js'

const NOW = Date.parse('2026-11-18T21:25:00.000Z')

describe('check-in notes', () => {
  it('treats a blank note as none and rejects a note that is too long', () => {
    assert.deepEqual(parseNote(undefined), { ok: true, note: null })
    assert.deepEqual(parseNote(null), { ok: true, note: null })
    assert.deepEqual(parseNote('   '), { ok: true, note: null })
    assert.deepEqual(parseNote('  sleepy  '), { ok: true, note: 'sleepy' })
    assert.deepEqual(parseNote(12), { ok: false, message: NOTE_INVALID })
    assert.deepEqual(parseNote('a\0b'), { ok: false, message: NOTE_INVALID })
    assert.equal(parseNote('a'.repeat(MAX_NOTE_LENGTH)).ok, true)
    assert.deepEqual(parseNote('a'.repeat(MAX_NOTE_LENGTH + 1)), { ok: false, message: NOTE_TOO_LONG })
    assert.equal(parseNote('🙂'.repeat(MAX_NOTE_LENGTH)).ok, true)
    assert.deepEqual(parseNote('🙂'.repeat(MAX_NOTE_LENGTH + 1)), { ok: false, message: NOTE_TOO_LONG })
  })
})

describe('check-in requests', () => {
  it('accepts energy alone and keeps mood and note optional', () => {
    assert.deepEqual(parseSave({ energy: 'low' }, NOW), {
      ok: true,
      value: { id: null, energy: 'low', mood: null, note: null, createdAt: null, updatedAt: null },
    })
    const saved = parseSave(
      {
        id: '00000000-0000-4000-8000-00000000C101',
        energy: 'great',
        mood: 'calm',
        note: '  ready  ',
        createdAt: '2026-11-18T21:20:00.000Z',
      },
      NOW,
    )
    assert.deepEqual(saved, {
      ok: true,
      value: {
        id: '00000000-0000-4000-8000-00000000c101',
        energy: 'great',
        mood: 'calm',
        note: 'ready',
        createdAt: '2026-11-18T21:20:00.000Z',
        updatedAt: null,
      },
    })
    const ahead = parseSave({ energy: 'okay', updatedAt: '2026-11-18T21:30:00.000Z' }, NOW)
    assert.equal(ahead.ok, true)
    if (ahead.ok) assert.equal(ahead.value.updatedAt, '2026-11-18T21:30:00.000Z')
  })

  it('rejects a missing energy, a mood that is not on the list, and a bad time', () => {
    assert.deepEqual(parseSave({}, NOW), { ok: false, message: ENERGY_REQUIRED })
    assert.deepEqual(parseSave({ energy: 'Low' }, NOW), { ok: false, message: ENERGY_REQUIRED })
    assert.deepEqual(parseSave({ energy: 'okay', mood: 'happy' }, NOW), { ok: false, message: MOOD_INVALID })
    assert.equal(parseSave({ energy: 'okay', mood: null }, NOW).ok, true)
    assert.equal(parseSave({ energy: 'okay', createdAt: 'yesterday' }, NOW).ok, false)
    assert.equal(parseSave({ energy: 'okay', updatedAt: '2026-11-18T21:30:00.001Z' }, NOW).ok, false)
    assert.equal(parseSave({ energy: 'okay', id: 'not-a-uuid' }, NOW).ok, false)
    assert.equal(parseSave(null, NOW).ok, false)
  })
})
