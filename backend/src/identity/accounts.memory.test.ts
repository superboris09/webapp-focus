import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { createIdentity } from './accounts.js'
import { MemoryAccountRepository, MemorySessionRepository } from './memory-repository.js'

describe('in-memory identity', () => {
  it('signs up, rotates the session on login, and logs out', async () => {
    const identity = createIdentity(new MemoryAccountRepository(), new MemorySessionRepository())
    const created = await identity.signup({
      username: 'ada_lovelace',
      email: 'Ada@Example.com',
      password: 'correct horse',
    })
    assert.equal(created.student.email, 'Ada@Example.com')
    assert.equal(identity.currentStudent(created.setCookie.split(';')[0])?.id, created.student.id)

    const loggedIn = await identity.login(
      { email: 'ada@example.com', password: 'correct horse' },
      created.setCookie.split(';')[0],
    )
    assert.notEqual(loggedIn.setCookie, created.setCookie)
    assert.equal(identity.currentStudent(created.setCookie.split(';')[0]), null)
    assert.equal(identity.currentStudent(loggedIn.setCookie.split(';')[0])?.username, 'ada_lovelace')

    identity.logout(loggedIn.setCookie.split(';')[0])
    assert.equal(identity.currentStudent(loggedIn.setCookie.split(';')[0]), null)
  })
})
