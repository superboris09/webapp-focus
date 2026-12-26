import { t } from '../i18n/translate'

export type AccountInput = {
  username: string
  email: string
  confirmEmail: string
  password: string
  confirm: string
}

export const USERNAME_MIN = 3
export const USERNAME_MAX = 32
export const EMAIL_MAX = 254
export const PASSWORD_MIN = 8
export const PASSWORD_MAX = 128

const USERNAME_CHARS = /^[A-Za-z0-9_-]+$/
const EMAIL_SHAPE = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/

export function emailError(email: string): string | null {
  const value = email.trim()
  if (!value) return t('auth.emailEmpty')
  if (value.length > EMAIL_MAX) return t('auth.emailLength', { max: EMAIL_MAX })
  if (value.includes('..') || !EMAIL_SHAPE.test(value)) {
    return t('auth.emailShape')
  }
  return null
}

export function usernameError(username: string): string | null {
  const value = username.trim()
  if (!value) return t('auth.usernameEmpty')
  if (value.length < USERNAME_MIN) return t('auth.usernameMin', { min: USERNAME_MIN })
  if (value.length > USERNAME_MAX) return t('auth.usernameMax', { max: USERNAME_MAX })
  if (!USERNAME_CHARS.test(value)) return t('auth.usernameChars')
  return null
}

export function loginPasswordError(password: string): string | null {
  if (!password) return t('auth.passwordEmpty')
  if (password.length > PASSWORD_MAX) return t('auth.passwordMax', { max: PASSWORD_MAX })
  return null
}

export function signupPasswordError(password: string): string | null {
  if (password.length < PASSWORD_MIN) return t('auth.passwordMin', { min: PASSWORD_MIN })
  if (password.length > PASSWORD_MAX) return t('auth.passwordMax', { max: PASSWORD_MAX })
  return null
}

export function loginUsernameError(username: string): string | null {
  const value = username.trim()
  if (!value) return t('auth.loginUsernameEmpty')
  if (value.length > USERNAME_MAX) return t('auth.usernameMax', { max: USERNAME_MAX })
  return null
}

export function loginErrors(username: string, password: string): Record<string, string> {
  const errors: Record<string, string> = {}
  const usernameMessage = loginUsernameError(username)
  if (usernameMessage) errors.username = usernameMessage
  const passwordMessage = loginPasswordError(password)
  if (passwordMessage) errors.password = passwordMessage
  return errors
}

export function forgotPasswordErrors(email: string): Record<string, string> {
  const errors: Record<string, string> = {}
  const emailMessage = emailError(email)
  if (emailMessage) errors.email = emailMessage
  return errors
}

export function resetPasswordErrors(password: string, confirm: string): Record<string, string> {
  const errors: Record<string, string> = {}
  const passwordMessage = signupPasswordError(password)
  if (passwordMessage) errors.password = passwordMessage
  if (confirm !== password) errors.confirm = t('auth.confirmPassword')
  return errors
}

export function signupErrors(input: AccountInput): Record<string, string> {
  const errors: Record<string, string> = {}
  const usernameMessage = usernameError(input.username)
  if (usernameMessage) errors.username = usernameMessage
  const emailMessage = emailError(input.email)
  if (emailMessage) errors.email = emailMessage
  if (input.confirmEmail.trim().toLowerCase() !== input.email.trim().toLowerCase()) {
    errors.confirmEmail = t('auth.confirmEmailMismatch')
  }
  const passwordMessage = signupPasswordError(input.password)
  if (passwordMessage) errors.password = passwordMessage
  if (input.confirm !== input.password) errors.confirm = t('auth.confirmPassword')
  return errors
}
