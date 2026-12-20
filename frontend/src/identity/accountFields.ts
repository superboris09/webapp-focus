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
  if (!value) return 'Enter an email address.'
  if (value.length > EMAIL_MAX) return `Use ${EMAIL_MAX} characters or fewer.`
  if (value.includes('..') || !EMAIL_SHAPE.test(value)) {
    return 'Enter an email address with a name and a domain.'
  }
  return null
}

export function usernameError(username: string): string | null {
  const value = username.trim()
  if (!value) return 'Choose a username for the account.'
  if (value.length < USERNAME_MIN) return `Use at least ${USERNAME_MIN} characters.`
  if (value.length > USERNAME_MAX) return `Use ${USERNAME_MAX} characters or fewer.`
  if (!USERNAME_CHARS.test(value)) return 'Use letters, numbers, hyphens, or underscores.'
  return null
}

export function loginPasswordError(password: string): string | null {
  if (!password) return 'Enter your password.'
  if (password.length > PASSWORD_MAX) return `Use ${PASSWORD_MAX} characters or fewer.`
  return null
}

export function signupPasswordError(password: string): string | null {
  if (password.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters.`
  if (password.length > PASSWORD_MAX) return `Use ${PASSWORD_MAX} characters or fewer.`
  return null
}

export function loginUsernameError(username: string): string | null {
  const value = username.trim()
  if (!value) return 'Enter your username.'
  if (value.length > USERNAME_MAX) return `Use ${USERNAME_MAX} characters or fewer.`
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

export function signupErrors(input: AccountInput): Record<string, string> {
  const errors: Record<string, string> = {}
  const usernameMessage = usernameError(input.username)
  if (usernameMessage) errors.username = usernameMessage
  const emailMessage = emailError(input.email)
  if (emailMessage) errors.email = emailMessage
  if (input.confirmEmail.trim().toLowerCase() !== input.email.trim().toLowerCase()) {
    errors.confirmEmail = 'Enter the same email again.'
  }
  const passwordMessage = signupPasswordError(input.password)
  if (passwordMessage) errors.password = passwordMessage
  if (input.confirm !== input.password) errors.confirm = 'Enter the same password again.'
  return errors
}
