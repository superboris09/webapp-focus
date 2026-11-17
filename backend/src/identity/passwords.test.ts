import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { hashPassword, verifyPassword } from './passwords.js'

describe('passwords', () => {
  it('stores a scrypt hash that is not the password', async () => {
    const password = 'correct horse'
    const first = await hashPassword(password)
    const second = await hashPassword(password)

    assert.notEqual(first, password)
    assert.equal(first.includes(password), false)
    assert.notEqual(first, second)
    assert.match(first, /^scrypt\$/)
    assert.equal(await verifyPassword(password, first), true)
    assert.equal(await verifyPassword('wrong-password', first), false)
    assert.equal(await verifyPassword(password, 'plain-text'), false)
  })
})
