import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { sqliteNeedsExperimentalFlag } from './run-with-sqlite.mjs'

describe('node:sqlite experimental flag', () => {
  it('is required only before the module was unflagged', () => {
    assert.equal(sqliteNeedsExperimentalFlag('22.5.0'), true)
    assert.equal(sqliteNeedsExperimentalFlag('v22.12.9'), true)
    assert.equal(sqliteNeedsExperimentalFlag('22.13.0'), false)
    assert.equal(sqliteNeedsExperimentalFlag('22.23.4'), false)
    assert.equal(sqliteNeedsExperimentalFlag('23.0.0'), true)
    assert.equal(sqliteNeedsExperimentalFlag('23.3.0'), true)
    assert.equal(sqliteNeedsExperimentalFlag('23.4.0'), false)
    assert.equal(sqliteNeedsExperimentalFlag('24.22.2'), false)
    assert.equal(sqliteNeedsExperimentalFlag('26.13.0'), false)
  })
})
