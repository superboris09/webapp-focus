export type AccountInput = {
  username: string
  email: string
  confirmEmail: string
  password: string
  confirm: string
}

export function emailError(email: string): string | null {
  const value = email.trim()
  if (!value) return 'Enter an email address.'
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return 'Enter an email address with a name and a domain.'
  return null
}

export function loginErrors(email: string, password: string): Record<string, string> {
  const errors: Record<string, string> = {}
  const emailMessage = emailError(email)
  if (emailMessage) errors.email = emailMessage
  if (!password) errors.password = 'Enter your password.'
  return errors
}

export function signupErrors(input: AccountInput): Record<string, string> {
  const errors: Record<string, string> = {}
  if (!input.username.trim()) errors.username = 'Choose a username for the account.'
  else if (input.username.trim().length < 3) errors.username = 'Use at least 3 characters.'
  const emailMessage = emailError(input.email)
  if (emailMessage) errors.email = emailMessage
  if (input.confirmEmail.trim().toLowerCase() !== input.email.trim().toLowerCase()) {
    errors.confirmEmail = 'Enter the same email again.'
  }
  if (input.password.length < 8) errors.password = 'Use at least 8 characters.'
  if (input.confirm !== input.password) errors.confirm = 'Enter the same password again.'
  return errors
}
