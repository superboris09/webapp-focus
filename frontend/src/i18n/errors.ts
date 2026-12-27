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
  'The server could not be reached.': 'errors.unreachable',
  'kind must be original or preview.': 'notes.kindMustBe',
  'Nothing to update.': 'notes.nothingToUpdate',
  'topicId is not a topic filter.': 'notes.topicFilterInvalid',
  'Choose notes to delete.': 'notes.chooseNotesToDelete',
  'Progress was not accepted.': 'notes.progressRejected',
  'Share request was not accepted.': 'notes.shareRejected',
  'Share links last at most 7 days.': 'notes.shareMaxDays',
  'Choose a topic from your library.': 'notes.chooseTopic',
  'Upload must be multipart/form-data.': 'notes.uploadMultipart',
  'topicId must be a UUID.': 'notes.topicIdUuid',
  'Choose at least one file.': 'notes.chooseFile',
  'Too many notes to delete at once.': 'notes.tooManyDelete',
  'Choose a subject or task from your timetable.': 'notes.linkInvalid',
  'That thought is not in your inbox.': 'brainDump.thoughtMissing',
  'bucket is not a brain dump view.': 'brainDump.bucketInvalid',
  'Write a thought first.': 'brainDump.textEmpty',
  'That thought is too long to keep. Try splitting it in two.': 'brainDump.textTooLong',
  'That thought could not be saved.': 'brainDump.textInvalid',
  'Choose inbox, task, note, or trash.': 'brainDump.chooseBucket',
  'Done needs to be yes or no.': 'brainDump.doneInvalid',
  'Only a task can be marked done.': 'brainDump.onlyTaskDone',
  'That thought could not be saved as a note. It is still in your inbox.': 'brainDump.noteFailed',
  'The server could not be reached. Nothing was lost.': 'brainDump.unreachable',
  'Your thoughts could not be loaded. Nothing was changed.': 'brainDump.loadFailed',
  'Choose low, okay, or great.': 'checkIn.energyRequired',
  'Choose a mood from the list, or leave it blank.': 'checkIn.moodInvalid',
  'That note is a bit long. A short line is enough.': 'checkIn.noteTooLong',
  'That note could not be saved.': 'checkIn.noteInvalid',
  'That check-in could not be saved.': 'checkIn.checkInInvalid',
  'That check-in could not be saved. It is still here.': 'checkIn.saveFailedStillHere',
  'Your check-ins could not be loaded. Nothing was changed.': 'checkIn.loadFailed',
  'Choose a week that starts on Monday.': 'reflection.weekInvalid',
  'The time zone could not be read.': 'reflection.zoneInvalid',
  'That note is a bit long. A few sentences are enough.': 'reflection.textTooLong',
  'Choose one or two tasks.': 'reflection.tasksInvalid',
  'That reflection could not be saved. It is still on this page.': 'reflection.bodyInvalid',
  'The server could not be reached. Your writing is still on this page.': 'reflection.unreachable',
  'This week could not be loaded. Your writing is still on this page.': 'reflection.loadFailed',
  'The account service is not connected. You were not signed in.': 'auth.loginUnavailable',
  'The account service is not connected. No account was created, and no confirmation email was sent.':
    'auth.signupUnavailable',
  'Could not continue with that sign-in. Try again, or use your username and password.': 'auth.oauthFailed',
  'An unverified account already uses that email. Sign in with your username and password.': 'auth.oauthUnverified',
  'If you already have an account, log in. A new one was not opened.': 'auth.signupExisting',
  'If an account exists for that email, we sent a reset link.': 'auth.forgotSent',
  'This reset link is invalid or has expired.': 'auth.resetInvalid',
  'The account service is not connected. No reset email was sent.': 'auth.forgotUnavailable',
  'The account service is not connected. The password was not changed.': 'auth.resetUnavailable',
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
