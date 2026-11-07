import { summarizeSessions } from '../focus/focusHistory'
import { listFocusSessions, type ListedFocusSession } from '../focus/focusSession'
import { readCurrentStudent, type Student } from '../identity/accountClient'

export const POMODORO_HREF = '/timer'
export const POMODORO_TITLE = 'Pomodoro'
export const POMODORO_ACTION = 'Open timer'

export type WeekState =
  | { kind: 'pending' }
  | { kind: 'guest' }
  | { kind: 'empty' }
  | { kind: 'ready'; sessions: ListedFocusSession[] }
  | { kind: 'unavailable' }

export type DashboardSnapshot = {
  student: Student | null
  week: WeekState
}

export const pendingDashboard: DashboardSnapshot = {
  student: null,
  week: { kind: 'pending' },
}

export function dashboardHeading(student: Student | null) {
  return student ? `Hello, ${student.username}.` : 'Start a session.'
}

export function dashboardLede(student: Student | null) {
  return student ? 'Pomodoro is open.' : 'Pomodoro is open. An account is optional.'
}

export function weekSummary(week: WeekState) {
  switch (week.kind) {
    case 'pending':
      return { line: 'Checking this week.', note: '' }
    case 'guest':
      return { line: 'No sessions yet.', note: 'Sign in when you want this week kept.' }
    case 'empty':
      return { line: 'No sessions yet.', note: 'Finished timers from the past seven days show up here.' }
    case 'unavailable':
      return { line: 'This week could not be loaded.', note: '' }
    case 'ready':
      return { line: summarizeSessions(week.sessions), note: '' }
  }
}

/**
 * Same-origin `/api` only, through the existing clients (`credentials: 'include'`).
 * A guest stays on the empty week. The week list is requested only after `/api/me`
 * returns a student. No other product API is called.
 */
export async function loadDashboard(signal?: AbortSignal): Promise<DashboardSnapshot> {
  const student = await readCurrentStudent()
  if (signal?.aborted) throw abortError()
  if (!student) return { student: null, week: { kind: 'guest' } }
  try {
    const sessions = await listFocusSessions('week', signal)
    if (sessions.length === 0) return { student, week: { kind: 'empty' } }
    return { student, week: { kind: 'ready', sessions } }
  } catch (error) {
    if (isAbort(error)) throw error
    return { student, week: { kind: 'unavailable' } }
  }
}

function abortError() {
  return new DOMException('The operation was aborted.', 'AbortError')
}

function isAbort(error: unknown) {
  return error instanceof DOMException && error.name === 'AbortError'
}
