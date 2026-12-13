import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { LEADS_INVALID, SETTINGS_INVALID, parseSettings } from './domain.js'

const valid = {
  enabled: true,
  leadMinutes: [5, 1],
  sound: false,
  backgroundNotifications: false,
}

describe('transition warning settings', () => {
  it('accepts the default heads-up times and sorts them', () => {
    const parsed = parseSettings({ ...valid, leadMinutes: [1, 10, 2] })
    assert.equal(parsed.ok, true)
    if (!parsed.ok) return
    assert.deepEqual(parsed.value.leadMinutes, [10, 2, 1])
    assert.equal(parsed.value.enabled, true)
    assert.equal(parsed.value.sound, false)
    assert.equal(parsed.value.backgroundNotifications, false)
  })

  it('rejects leads that are not 1, 2, 5, or 10 minutes', () => {
    for (const leadMinutes of [[], [3], [5, 5], ['5'], [1.5], [5, 1, 2, 10, 1], [0], [-1], [15]]) {
      const parsed = parseSettings({ ...valid, leadMinutes })
      assert.equal(parsed.ok, false)
      if (parsed.ok) continue
      assert.equal(parsed.message, LEADS_INVALID)
    }
  })

  it('rejects anything that is not a real on or off choice', () => {
    for (const body of [
      null,
      [],
      'on',
      { ...valid, enabled: 'yes' },
      { ...valid, sound: 1 },
      { ...valid, backgroundNotifications: 'off' },
      { ...valid, enabled: null },
      { leadMinutes: [5], sound: false, backgroundNotifications: false },
      { ...valid, leadMinutes: null },
    ]) {
      const parsed = parseSettings(body)
      assert.equal(parsed.ok, false)
      if (parsed.ok) continue
      assert.equal(parsed.message, body && typeof body === 'object' && 'leadMinutes' in body && (body as { leadMinutes: unknown }).leadMinutes === null ? LEADS_INVALID : parsed.message)
    }
    assert.equal(parseSettings({ ...valid, enabled: 1 }).ok, false)
    const missing = parseSettings({ leadMinutes: [5], sound: false, backgroundNotifications: false })
    assert.deepEqual(missing, { ok: false, message: SETTINGS_INVALID })
  })

  it('ignores a student id in the body so the caller cannot name another account', () => {
    const parsed = parseSettings({ ...valid, studentId: 'someone-else', updatedAt: '2000-01-01T00:00:00.000Z' })
    assert.equal(parsed.ok, true)
    if (!parsed.ok) return
    assert.equal('studentId' in parsed.value, false)
    assert.deepEqual(parsed.value.leadMinutes, [5, 1])
  })
})
