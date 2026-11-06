import { describe, expect, it } from 'vitest'
import {
  INVALID_MESSAGE,
  LOGIN_UNAVAILABLE,
  SIGNUP_UNAVAILABLE,
  assessLogin,
  assessSignup,
  idleAccount,
  requestLogin,
  requestSignup,
  reviseAccount,
} from './accountClient'
import type { AccountInput } from './accountFields'

const validSignup = (): AccountInput => ({
  username: 'ada',
  email: 'a@b.c',
  confirmEmail: 'A@B.C',
  password: 'long-enough',
  confirm: 'long-enough',
})

describe('account client', () => {
  it('starts idle and never reports a session', () => {
    expect(idleAccount.state).toBe('idle')
    expect(idleAccount).not.toHaveProperty('ready')
    expect(idleAccount).not.toHaveProperty('authenticated')
  })

  it('keeps an invalid login as invalid, including a blank password', () => {
    const result = assessLogin('a@b.c', '')
    expect(result.state).toBe('invalid')
    expect(result.message).toBe(INVALID_MESSAGE)
    expect(result.errors.password).toBe('Enter your password.')
    expect(result).not.toHaveProperty('ready')
  })

  it('does not treat a valid-looking login as signed in', async () => {
    const shape = assessLogin('student@school.edu', ' ')
    expect(shape.state).toBe('submitting')
    expect(shape.message).toBe('')
    expect(shape).not.toHaveProperty('ready')
    expect(shape).not.toHaveProperty('authenticated')

    const result = await requestLogin()
    expect(result.state).toBe('unavailable')
    expect(result.message).toBe(LOGIN_UNAVAILABLE)
    expect(result.message.toLowerCase()).not.toContain('accepted')
    expect(result.message.toLowerCase()).not.toContain('opens next')
    expect(result).not.toHaveProperty('ready')
    expect(result).not.toHaveProperty('authenticated')
    expect(result).not.toHaveProperty('token')
  })

  it('does not pretend a confirmation email was sent', async () => {
    const shape = assessSignup(validSignup())
    expect(shape.state).toBe('submitting')
    expect(shape.errors).toEqual({})

    const result = await requestSignup()
    expect(result.state).toBe('unavailable')
    expect(result.message).toBe(SIGNUP_UNAVAILABLE)
    expect(result.message.toLowerCase()).not.toContain('check ')
    expect(result.message.toLowerCase()).toContain('no confirmation email')
    expect(result).not.toHaveProperty('ready')
  })

  it('updates field errors after an attempt and clears them when the shape is fixed', () => {
    const invalid = assessSignup({ ...validSignup(), username: 'no' })
    expect(invalid.state).toBe('invalid')

    const still = reviseAccount(invalid, { email: 'Enter an email address.' })
    expect(still.state).toBe('invalid')
    expect(still.errors).toEqual({ email: 'Enter an email address.' })
    expect(still.message).toBe(INVALID_MESSAGE)

    expect(reviseAccount(still, {})).toEqual(idleAccount)

    const unavailable = {
      state: 'unavailable' as const,
      errors: {},
      message: SIGNUP_UNAVAILABLE,
    }
    expect(reviseAccount(unavailable, {})).toEqual(idleAccount)
    expect(reviseAccount(unavailable, { username: 'Use at least 3 characters.' }).state).toBe('invalid')
  })
})
