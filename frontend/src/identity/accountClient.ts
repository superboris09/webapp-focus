import { loginErrors, signupErrors, type AccountInput } from './accountFields'

/**
 * Account attempts are not sessions.
 * `submitting` means the field shape is acceptable and a request may be attempted.
 * `unavailable` means the account service is not connected.
 * No state here means the person is signed in.
 */
export type AccountState = 'idle' | 'invalid' | 'submitting' | 'unavailable'

export type AccountResult = {
  state: AccountState
  errors: Record<string, string>
  message: string
}

export const INVALID_MESSAGE = 'Check the highlighted fields.'

export const LOGIN_UNAVAILABLE =
  'The account service is not connected. You were not signed in.'

export const SIGNUP_UNAVAILABLE =
  'The account service is not connected. No account was created, and no confirmation email was sent.'

export const idleAccount: AccountResult = { state: 'idle', errors: {}, message: '' }

export function assessLogin(email: string, password: string): AccountResult {
  const errors = loginErrors(email, password)
  if (Object.keys(errors).length > 0) return { state: 'invalid', errors, message: INVALID_MESSAGE }
  return { state: 'submitting', errors: {}, message: '' }
}

export function assessSignup(input: AccountInput): AccountResult {
  const errors = signupErrors(input)
  if (Object.keys(errors).length > 0) return { state: 'invalid', errors, message: INVALID_MESSAGE }
  return { state: 'submitting', errors: {}, message: '' }
}

export function requestLogin(): Promise<AccountResult> {
  return Promise.resolve({ state: 'unavailable', errors: {}, message: LOGIN_UNAVAILABLE })
}

export function requestSignup(): Promise<AccountResult> {
  return Promise.resolve({ state: 'unavailable', errors: {}, message: SIGNUP_UNAVAILABLE })
}

export function reviseAccount(current: AccountResult, errors: Record<string, string>): AccountResult {
  if (current.state === 'submitting') return current
  if (current.state !== 'invalid' && current.state !== 'unavailable') return current
  if (Object.keys(errors).length === 0) return idleAccount
  return { state: 'invalid', errors, message: INVALID_MESSAGE }
}
