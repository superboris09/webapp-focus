/**
 * Rules for the floating Brain Dump corner and the post-Pomodoro reminder.
 * These helpers do not talk to the network.
 */

import type { SessionMode } from '../focus/focusSession'
import type { Phase } from '../focus/timerRun'
import type { BrainItem } from './model'

export const REMINDER_STORAGE_KEY = 'focus.brainDumpReminder'

const FEATURE_PREFIXES = [
  '/dashboard',
  '/timer',
  '/focus',
  '/timetable',
  '/study',
  '/flashcards',
  '/notes',
  '/check-in',
  '/reflection',
  '/performance',
] as const

export function isSignedInFeaturePath(pathname: string): boolean {
  if (pathname === '/brain-dump' || pathname.startsWith('/brain-dump/')) return false
  return FEATURE_PREFIXES.some((path) => pathname === path || pathname.startsWith(`${path}/`))
}

/** The corner stays off public pages, the Brain Dump page, and signed-out visits. */
export function shouldShowBrainDumpCorner(pathname: string, signedIn: boolean): boolean {
  return signedIn && isSignedInFeaturePath(pathname)
}

/** Inbox thoughts and unfinished tasks are the items still waiting. */
export function pendingBrainItems(items: readonly BrainItem[]): BrainItem[] {
  return items.filter((item) => item.bucket === 'inbox' || (item.bucket === 'task' && !item.done))
}

export function capturedDuringSession(item: BrainItem, startedAt: string): boolean {
  if (!startedAt) return false
  const start = Date.parse(startedAt)
  const created = Date.parse(item.createdAt)
  return Number.isFinite(start) && Number.isFinite(created) && created >= start
}

export function workSessionJustFinished(input: {
  previousPhase: Phase
  phase: Phase
  mode: SessionMode
}): boolean {
  return input.previousPhase === 'running' && input.phase === 'finished' && input.mode === 'work'
}

export function shouldShowBrainDumpReminder(input: {
  justFinished: boolean
  runId: string
  alreadyShown: boolean
  pendingCount: number
}): boolean {
  return input.justFinished && input.runId.length > 0 && !input.alreadyShown && input.pendingCount > 0
}

type ReminderStorage = {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

function readShownIds(storage: ReminderStorage): string[] {
  try {
    const raw = storage.getItem(REMINDER_STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter((entry): entry is string => typeof entry === 'string' && entry.length > 0)
  } catch {
    return []
  }
}

export function reminderAlreadyShown(storage: ReminderStorage, runId: string): boolean {
  return runId.length > 0 && readShownIds(storage).includes(runId)
}

export function markReminderShown(storage: ReminderStorage, runId: string): void {
  if (runId.length === 0) return
  const next = [...readShownIds(storage).filter((id) => id !== runId), runId].slice(-20)
  try {
    storage.setItem(REMINDER_STORAGE_KEY, JSON.stringify(next))
  } catch {
    /* a full store still leaves the in-memory guard */
  }
}
