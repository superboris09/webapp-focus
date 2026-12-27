import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { parseForgotPassword, parseLogin, parseResetPassword, parseSignup } from './fields.js'

const signup = {
  username: 'ada_lovelace',
  email: 'Ada@Example.com',
  password: 'correct horse',
}

describe('parseSignup', () => {
  it('trims the username and email and keeps the password exactly', () => {
    const parsed = parseSignup({
      username: '  ada  ',
      email: '  Ada@Example.com  ',
      password: ' 1234567',
      confirm: 'other',
      confirmEmail: 'other@example.com',
    })
    assert.equal(parsed.ok, true)
    if (!parsed.ok) return
    assert.equal(parsed.value.username, 'ada')
    assert.equal(parsed.value.usernameKey, 'ada')
    assert.equal(parsed.value.email, 'Ada@Example.com')
    assert.equal(parsed.value.emailKey, 'ada@example.com')
    assert.equal(parsed.value.password, ' 1234567')
  })

  it('matches the account form limits', () => {
    assert.deepEqual(parseSignup({ ...signup, username: 'ad' }), {
      ok: false,
      errors: { username: 'Use at least 3 characters.' },
    })
    assert.deepEqual(parseSignup({ ...signup, username: 'a'.repeat(32) }).ok, true)
    assert.deepEqual(parseSignup({ ...signup, username: 'a'.repeat(33) }), {
      ok: false,
      errors: { username: 'Use 32 characters or fewer.' },
    })
    assert.deepEqual(parseSignup({ ...signup, username: 'bad name' }), {
      ok: false,
      errors: { username: 'Use letters, numbers, hyphens, or underscores.' },
    })
    assert.equal(parseSignup({ ...signup, username: 'ok-name_1' }).ok, true)

    assert.deepEqual(parseSignup({ ...signup, email: '' }), {
      ok: false,
      errors: { email: 'Enter an email address.' },
    })
    assert.deepEqual(parseSignup({ ...signup, email: 'a@b..c' }), {
      ok: false,
      errors: { email: 'Enter an email address with a name and a domain.' },
    })
    const room = '@b.co'.length
    assert.equal(parseSignup({ ...signup, email: `${'a'.repeat(254 - room)}@b.co` }).ok, true)
    assert.deepEqual(parseSignup({ ...signup, email: `${'a'.repeat(255 - room)}@b.co` }), {
      ok: false,
      errors: { email: 'Use 254 characters or fewer.' },
    })

    assert.deepEqual(parseSignup({ ...signup, password: 'short' }), {
      ok: false,
      errors: { password: 'Use at least 8 characters.' },
    })
    assert.equal(parseSignup({ ...signup, password: 'a'.repeat(128) }).ok, true)
    assert.deepEqual(parseSignup({ ...signup, password: 'a'.repeat(129) }), {
      ok: false,
      errors: { password: 'Use 128 characters or fewer.' },
    })
  })

  it('reports every invalid field and rejects a non-object body', () => {
    assert.deepEqual(parseSignup({ username: 'no', email: 'not-an-email', password: 'short' }), {
      ok: false,
      errors: {
        username: 'Use at least 3 characters.',
        email: 'Enter an email address with a name and a domain.',
        password: 'Use at least 8 characters.',
      },
    })
    assert.deepEqual(parseSignup(null), { ok: false, errors: {} })
    assert.deepEqual(parseSignup(['ada', 'a@b.c', 'long-enough']), { ok: false, errors: {} })
  })
})

describe('parseLogin', () => {
  it('does not apply the signup minimum and still caps the length', () => {
    assert.equal(parseLogin({ username: '  ada  ', password: ' ' }).ok, true)
    assert.equal(parseLogin({ username: 'ada', password: 'short' }).ok, true)
    const parsed = parseLogin({ username: '  Ada_Lovelace  ', password: 'secret' })
    assert.equal(parsed.ok, true)
    if (parsed.ok) {
      assert.equal(parsed.value.username, 'Ada_Lovelace')
      assert.equal(parsed.value.usernameKey, 'ada_lovelace')
    }
    assert.deepEqual(parseLogin({ username: 'ada', password: '' }), {
      ok: false,
      errors: { password: 'Enter your password.' },
    })
    assert.deepEqual(parseLogin({ username: '', password: 'secret' }), {
      ok: false,
      errors: { username: 'Enter your username.' },
    })
    assert.deepEqual(parseLogin({ username: 'ada', password: 'a'.repeat(129) }), {
      ok: false,
      errors: { password: 'Use 128 characters or fewer.' },
    })
  })
})

describe('parseForgotPassword', () => {
  it('trims the email and keeps a German locale when asked', () => {
    const parsed = parseForgotPassword({ email: '  Ada@Example.com  ', locale: 'de' })
    assert.equal(parsed.ok, true)
    if (!parsed.ok) return
    assert.equal(parsed.value.email, 'Ada@Example.com')
    assert.equal(parsed.value.emailKey, 'ada@example.com')
    assert.equal(parsed.value.locale, 'de')
  })
})

describe('parseResetPassword', () => {
  it('keeps the password exactly and rejects a short one', () => {
    const token = 'a'.repeat(32)
    const parsed = parseResetPassword({ token, password: ' 1234567' })
    assert.equal(parsed.ok, true)
    if (parsed.ok) assert.equal(parsed.value.password, ' 1234567')
    assert.deepEqual(parseResetPassword({ token, password: 'short' }), {
      ok: false,
      errors: { password: 'Use at least 8 characters.' },
    })
  })
})
