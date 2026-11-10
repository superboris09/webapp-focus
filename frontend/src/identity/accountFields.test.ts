import { describe, expect, it } from 'vitest'
import {
  EMAIL_MAX,
  PASSWORD_MAX,
  PASSWORD_MIN,
  USERNAME_MAX,
  USERNAME_MIN,
  emailError,
  loginErrors,
  loginPasswordError,
  signupErrors,
  signupPasswordError,
  usernameError,
  type AccountInput,
} from './accountFields'

const validSignup = (): AccountInput => ({
  username: 'ada_lovelace',
  email: 'Ada@Example.com',
  confirmEmail: 'ada@example.com',
  password: 'correct horse',
  confirm: 'correct horse',
})

describe('emailError', () => {
  it('trims and accepts a normal address', () => {
    expect(emailError('  a@b.c  ')).toBeNull()
    expect(emailError('first.last+tag@school.edu')).toBeNull()
  })

  it('rejects an empty address', () => {
    expect(emailError('   ')).toBe('Enter an email address.')
  })

  it('rejects a domain with an empty label such as a@b..c', () => {
    expect(emailError('a@b..c')).toBe('Enter an email address with a name and a domain.')
    expect(emailError('a@b.c.')).toBe('Enter an email address with a name and a domain.')
    expect(emailError('a@.b.c')).toBe('Enter an email address with a name and a domain.')
    expect(emailError('a..b@c.com')).toBe('Enter an email address with a name and a domain.')
  })

  it('caps the length at 254 characters', () => {
    const room = '@b.co'.length
    expect(emailError(`${'a'.repeat(EMAIL_MAX - room)}@b.co`)).toBeNull()
    expect(emailError(`${'a'.repeat(EMAIL_MAX - room + 1)}@b.co`)).toBe(
      `Use ${EMAIL_MAX} characters or fewer.`,
    )
    expect(EMAIL_MAX).toBe(254)
  })
})

describe('usernameError', () => {
  it('trims, then checks length and the allowed character set', () => {
    expect(usernameError('  ada  ')).toBeNull()
    expect(usernameError('   ')).toBe('Choose a username for the account.')
    expect(usernameError('ad')).toBe(`Use at least ${USERNAME_MIN} characters.`)
    expect(usernameError('a'.repeat(USERNAME_MAX))).toBeNull()
    expect(usernameError('a'.repeat(USERNAME_MAX + 1))).toBe(
      `Use ${USERNAME_MAX} characters or fewer.`,
    )
    expect(usernameError('bad name')).toBe('Use letters, numbers, hyphens, or underscores.')
    expect(usernameError('ok-name_1')).toBeNull()
    expect(USERNAME_MIN).toBe(3)
    expect(USERNAME_MAX).toBe(32)
  })
})

describe('passwords', () => {
  it('keeps the signup minimum and adds an upper bound without trimming', () => {
    expect(signupPasswordError('short')).toBe(`Use at least ${PASSWORD_MIN} characters.`)
    expect(signupPasswordError(' 1234567')).toBeNull()
    expect(signupPasswordError('a'.repeat(PASSWORD_MAX))).toBeNull()
    expect(signupPasswordError('a'.repeat(PASSWORD_MAX + 1))).toBe(
      `Use ${PASSWORD_MAX} characters or fewer.`,
    )
    expect(PASSWORD_MIN).toBe(8)
    expect(PASSWORD_MAX).toBe(128)
  })

  it('does not apply the signup minimum to login, and still caps the length', () => {
    expect(loginPasswordError('')).toBe('Enter your password.')
    expect(loginPasswordError(' ')).toBeNull()
    expect(loginPasswordError('short')).toBeNull()
    expect(loginPasswordError('a'.repeat(PASSWORD_MAX + 1))).toBe(
      `Use ${PASSWORD_MAX} characters or fewer.`,
    )
  })
})

describe('signupErrors', () => {
  it('accepts a valid account and compares email without case', () => {
    expect(signupErrors(validSignup())).toEqual({})
  })

  it('compares passwords exactly and does not trim them', () => {
    const errors = signupErrors({ ...validSignup(), confirm: 'correct horse ' })
    expect(errors.confirm).toBe('Enter the same password again.')
    expect(errors.password).toBeUndefined()
  })

  it('rejects a confirmation email that differs after trimming', () => {
    const errors = signupErrors({ ...validSignup(), confirmEmail: 'other@example.com' })
    expect(errors.confirmEmail).toBe('Enter the same email again.')
  })
})

describe('loginErrors', () => {
  it('returns field messages and nothing for a shape that can be submitted', () => {
    expect(loginErrors('a@b..c', '')).toEqual({
      email: 'Enter an email address with a name and a domain.',
      password: 'Enter your password.',
    })
    expect(loginErrors('  a@b.c  ', ' ')).toEqual({})
  })
})
