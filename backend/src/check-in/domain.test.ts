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
    assert.deepEqual(parseSave({ energy: 'low' }), {
      ok: true,
      value: {
        id: null,
        energy: 'low',
        mood: null,
        note: null,
        createdAt: null,
        phoneCopy: false,
        baseUpdatedAt: null,
        linkPresent: false,
        moduleId: null,
        taskId: null,
      },
    })
    const saved = parseSave(
      {
        id: '00000000-0000-4000-8000-00000000C101',
        energy: 'great',
        mood: 'calm',
        note: '  ready  ',
        createdAt: '2026-11-18T21:20:00.000Z',
      },
    )
    assert.deepEqual(saved, {
      ok: true,
      value: {
        id: '00000000-0000-4000-8000-00000000c101',
        energy: 'great',
        mood: 'calm',
        note: 'ready',
        createdAt: '2026-11-18T21:20:00.000Z',
        phoneCopy: false,
        baseUpdatedAt: null,
        linkPresent: false,
        moduleId: null,
        taskId: null,
      },
    })
    const based = parseSave({
      energy: 'okay',
      baseUpdatedAt: '2026-11-18T21:20:00.000Z',
    })
    assert.equal(based.ok, true)
    if (based.ok) {
      assert.equal(based.value.phoneCopy, true)
      assert.equal(based.value.baseUpdatedAt, '2026-11-18T21:20:00.000Z')
    }
    const phoneTime = parseSave({ energy: 'okay', updatedAt: '2026-11-18T20:00:00.000Z' })
    assert.equal(phoneTime.ok, true)
    if (phoneTime.ok) {
      assert.equal(phoneTime.value.phoneCopy, true)
      assert.equal(phoneTime.value.baseUpdatedAt, null)
    }
    const phoneSent = parseSave({ energy: 'okay', sentAt: '2026-11-18T21:25:00.000Z' })
    assert.equal(phoneSent.ok, true)
    if (phoneSent.ok) assert.equal(phoneSent.value.phoneCopy, true)
    const emptyBase = parseSave({ energy: 'okay', baseUpdatedAt: null })
    assert.equal(emptyBase.ok, true)
    if (emptyBase.ok) {
      assert.equal(emptyBase.value.phoneCopy, true)
      assert.equal(emptyBase.value.baseUpdatedAt, null)
    }
  })

  it('rejects a missing energy, a mood that is not on the list, and a bad time', () => {
    assert.deepEqual(parseSave({}), { ok: false, message: ENERGY_REQUIRED })
    assert.deepEqual(parseSave({ energy: 'Low' }), { ok: false, message: ENERGY_REQUIRED })
    assert.deepEqual(parseSave({ energy: 'okay', mood: 'happy' }), { ok: false, message: MOOD_INVALID })
    assert.equal(parseSave({ energy: 'okay', mood: null }).ok, true)
    assert.equal(parseSave({ energy: 'okay', createdAt: 'yesterday' }).ok, false)
    assert.equal(parseSave({ energy: 'okay', updatedAt: 'not a time' }).ok, false)
    assert.equal(parseSave({ energy: 'okay', sentAt: 'not a time' }).ok, false)
    assert.equal(parseSave({ energy: 'okay', baseUpdatedAt: 'not-a-time' }).ok, false)
    assert.equal(parseSave({ energy: 'okay', baseUpdatedAt: '1999-12-31T23:59:59.000Z' }).ok, false)
    assert.equal(parseSave({ energy: 'okay', id: 'not-a-uuid' }).ok, false)
    assert.equal(parseSave(null).ok, false)
  })
})
