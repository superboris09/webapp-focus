/**
 * Words the weekly reflection page shows.
 * The counts come from `domain.ts`. This file only turns them into calm copy.
 * Sample performance numbers are not built here.
 */

import { formatDuration, type Energy, type WeekSummary } from './domain'

export const FOCUS_EMPTY = {
  title: 'No focus sessions this week',
  detail: 'A quiet timer week is allowed. One short session is enough whenever you want it.',
}

export const BRAIN_EMPTY = {
  title: 'Nothing new in Brain dump',
  detail: 'Thoughts can wait. There is nothing you need to catch up on.',
}

export const CHECK_IN_EMPTY = {
  title: 'No check-ins this week',
  detail: 'Energy notes are optional. They show up here after you check in.',
}

export const NOTES_EMPTY = {
  title: 'No new notes this week',
  detail: 'Notes you add will be listed here.',
}

export const NOTES_GUEST = {
  title: 'Notes stay with an account',
  detail: 'This device does not keep a note library. You can still reflect on the week.',
}

export const NOTES_UNAVAILABLE = {
  title: 'Notes could not be loaded',
  detail: 'The rest of this week is still here. Nothing was changed.',
}

export const WENT_WELL_CHIPS = ['I started', 'I finished a session', 'I rested', 'I asked for help'] as const
export const WAS_HARD_CHIPS = ['Getting started', 'Staying with it', 'Too many tasks', 'Low energy'] as const
export const TRY_NEXT_CHIPS = ['One short session', 'A smaller task', 'A real break', 'Write it down first'] as const

export const GUEST_STORAGE_KEY = 'focus.reflection.guest'
export const DRAFT_STORAGE_KEY = 'focus.reflection.drafts'
export const NUDGE_DISMISS_KEY = 'focus.reflection.nudge-dismissed'
export const GUEST_STORAGE_LABEL = 'Saved only on this device.'
export const ACCOUNT_STORAGE_LABEL = 'Kept with your account.'
export const OFFLINE_STORAGE_LABEL = 'Your account could not be reached. Saved only on this device.'
export const LOAD_FAILED = 'This week could not be loaded. Your writing is still on this page.'
export const SAVE_FAILED = 'That reflection could not be saved. It is still on this page.'
export const DRAFT_FAILED = 'This browser could not store the draft. Your writing is still on this page.'
export const DEVICE_SAVE_FAILED = 'This browser could not store that reflection. It is still on this page.'

export type FormFields = {
  wentWell: string
  wasHard: string
  tryNext: string
  focusTaskIds: string[]
}

export function emptyForm(): FormFields {
  return { wentWell: '', wasHard: '', tryNext: '', focusTaskIds: [] }
}

export function sessionCountLabel(count: number): string {
  return count === 1 ? '1 focus session' : `${count} focus sessions`
}

export function focusTimeLabel(totalSeconds: number): string {
  return `Focus time: ${formatDuration(totalSeconds)}`
}

export function bestDayLabel(label: string): string {
  return `Best day: ${label}`
}

export function dayLine(label: string, seconds: number, sessions: number): string {
  if (sessions <= 0) return `${label}: No focus time`
  const noun = sessions === 1 ? 'session' : 'sessions'
  return `${label}: ${formatDuration(seconds)}, ${sessions} ${noun}`
}

export function brainLine(summary: WeekSummary['brainDump']): string | null {
  if (
    summary.thoughtsCaptured === 0 &&
    summary.tasksCreated === 0 &&
    summary.tasksCompleted === 0 &&
    summary.notesSaved === 0 &&
    summary.openTaskCount === 0
  ) {
    return null
  }
  return [
    `${countNoun(summary.thoughtsCaptured, 'thought', 'thoughts')} captured`,
    `${countNoun(summary.tasksCreated, 'task', 'tasks')} created`,
    `${countNoun(summary.tasksCompleted, 'task', 'tasks')} completed`,
    `${countNoun(summary.notesSaved, 'thought', 'thoughts')} saved as notes`,
    `${countNoun(summary.openTaskCount, 'open task', 'open tasks')} for next week`,
  ].join('. ')
}

export function energyLine(count: number, energy: Energy): string {
  const label = energy === 'low' ? 'Low' : energy === 'okay' ? 'Okay' : 'Great'
  return `${label}: ${countNoun(count, 'check-in', 'check-ins')}`
}

export function followLine(label: string, sessions: number): string {
  const noun = sessions === 1 ? 'focus session' : 'focus sessions'
  return `${label}: ${sessions} ${noun} after a check-in`
}

export function notesCopy(notes: WeekSummary['notes']): { title: string; detail: string } | null {
  if (!notes.available) return notes.reason === 'guest' ? NOTES_GUEST : NOTES_UNAVAILABLE
  if (notes.count === 0) return NOTES_EMPTY
  return null
}

/** The lines a week section shows, so tests can lock the wording without a browser. */
export function summaryLines(summary: WeekSummary): string[] {
  const lines = [summary.sentence]
  if (summary.focus.sessionsCompleted === 0) lines.push(FOCUS_EMPTY.title, FOCUS_EMPTY.detail)
  else {
    lines.push(sessionCountLabel(summary.focus.sessionsCompleted), focusTimeLabel(summary.focus.totalSeconds))
    if (summary.focus.bestDay) lines.push(bestDayLabel(summary.focus.bestDay.label))
    for (const day of summary.focus.days) lines.push(dayLine(day.label, day.seconds, day.sessions))
  }
  const brain = brainLine(summary.brainDump)
  if (!brain) lines.push(BRAIN_EMPTY.title, BRAIN_EMPTY.detail)
  else lines.push(brain)
  if (summary.checkIn.total === 0) lines.push(CHECK_IN_EMPTY.title, CHECK_IN_EMPTY.detail)
  else {
    lines.push(`${summary.checkIn.total} check-ins`)
    lines.push(energyLine(summary.checkIn.distribution.low, 'low'))
    lines.push(energyLine(summary.checkIn.distribution.okay, 'okay'))
    lines.push(energyLine(summary.checkIn.distribution.great, 'great'))
    if (summary.checkIn.highest?.when) lines.push(`Highest energy ${summary.checkIn.highest.when}`)
    for (const row of summary.checkIn.sessionsByEnergy) lines.push(followLine(row.label, row.sessions))
    for (const item of summary.checkIn.items) {
      lines.push(`${item.dayLabel}: ${item.energyLabel}${item.moodLabel ? `, ${item.moodLabel}` : ''}`)
    }
  }
  const notes = notesCopy(summary.notes)
  if (notes) lines.push(notes.title, notes.detail)
  else if (summary.notes.available) {
    for (const note of summary.notes.created) lines.push(note.name)
  }
  return lines
}

export function toggleChip(current: string, chip: string): string {
  const lines = current.split('\n')
  const index = lines.findIndex((line) => line.trim() === chip)
  if (index >= 0) {
    lines.splice(index, 1)
    return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()
  }
  const trimmed = current.replace(/\s+$/g, '')
  if (trimmed.length === 0) return chip
  return `${trimmed}\n${chip}`
}

export function chipSelected(current: string, chip: string): boolean {
  return current.split('\n').some((line) => line.trim() === chip)
}

export function toggleFocusTask(ids: readonly string[], id: string): string[] {
  if (ids.includes(id)) return ids.filter((item) => item !== id)
  if (ids.length >= 2) return [...ids]
  return [...ids, id]
}

export function resolveForm(draft: FormFields | null, saved: FormFields | null): FormFields {
  if (draft) return { ...draft, focusTaskIds: [...draft.focusTaskIds] }
  if (saved) return { ...saved, focusTaskIds: [...saved.focusTaskIds] }
  return emptyForm()
}

/** A draft always wins. A device copy wins when the account has nothing, or when the device copy is newer. */
export function chooseForm(
  draft: FormFields | null,
  saved: FormFields | null,
  device: FormFields | null,
  deviceIsNewer: boolean,
): FormFields {
  if (draft) return resolveForm(draft, null)
  if (device && (deviceIsNewer || !saved)) return resolveForm(device, null)
  return resolveForm(null, saved)
}

export function sameForm(left: FormFields, right: FormFields): boolean {
  return (
    left.wentWell === right.wentWell &&
    left.wasHard === right.wasHard &&
    left.tryNext === right.tryNext &&
    left.focusTaskIds.length === right.focusTaskIds.length &&
    left.focusTaskIds.every((id, index) => id === right.focusTaskIds[index])
  )
}

export function formFromReflection(value: {
  wentWell: string | null
  wasHard: string | null
  tryNext: string | null
  focusTaskIds: readonly string[]
} | null): FormFields | null {
  if (!value) return null
  return {
    wentWell: value.wentWell ?? '',
    wasHard: value.wasHard ?? '',
    tryNext: value.tryNext ?? '',
    focusTaskIds: [...value.focusTaskIds],
  }
}

function countNoun(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`
}
