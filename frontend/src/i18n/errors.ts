import { t } from './translate'

const EXACT: Record<string, string> = {
  'Sign in to continue.': 'errors.signIn',
  'Too many attempts. Please try again later.': 'errors.rateLimitedLater',
  'The username or password does not match an account.': 'errors.loginRejected',
  'The account could not be created.': 'errors.signupRejected',
  'Check the highlighted fields.': 'errors.checkFields',
  'Not found.': 'errors.notFound',
  'Notes are not available right now.': 'errors.notesUnavailable',
  'That request was not accepted.': 'errors.requestRejected',
  'Nothing was uploaded.': 'errors.nothingUploaded',
  'Enter a topic name.': 'errors.topicName',
  'Keep the topic name under 80 characters.': 'errors.topicNameLength',
  'Enter a note name.': 'errors.noteName',
  'Keep the note name under 255 characters.': 'errors.noteNameLength',
  'Choose one week.': 'errors.chooseWeek',
  'That timezone is not recognized.': 'errors.timezone',
  'week must be current.': 'errors.weekCurrent',
  'The account service is not connected. You were not signed in.': 'auth.loginUnavailable',
  'The account service is not connected. No account was created, and no confirmation email was sent.':
    'auth.signupUnavailable',
  'Could not continue with that sign-in. Try again, or use your username and password.': 'auth.oauthFailed',
  'If you already have an account, log in. A new one was not opened.': 'auth.signupExisting',
}

const RATE_LIMIT = /^Too many attempts\. Please try again in (\d+) (minute|minutes)\.$/

/** Map known backend or client English messages onto the current language. Unknown text is returned unchanged. */
export function mapUserFacingMessage(message: string): string {
  const exact = EXACT[message]
  if (exact) return t(exact)
  const rate = RATE_LIMIT.exec(message)
  if (rate) {
    const count = Number(rate[1])
    return t('errors.rateLimited', { count })
  }
  return message
}
