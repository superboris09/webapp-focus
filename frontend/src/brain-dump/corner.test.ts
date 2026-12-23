import { describe, expect, it } from 'vitest'
import {
  capturedDuringSession,
  isSignedInFeaturePath,
  markReminderShown,
  pendingBrainItems,
  reminderAlreadyShown,
  shouldShowBrainDumpCorner,
  shouldShowBrainDumpReminder,
  workSessionJustFinished,
} from './corner'
import type { BrainItem } from './model'

const NOW = '2026-12-23T12:00:00.000Z'

function item(partial: Partial<BrainItem> & Pick<BrainItem, 'id' | 'text'>): BrainItem {
  return {
    bucket: 'inbox',
    done: false,
    noteDocumentId: null,
    discardedFrom: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...partial,
  }
}

describe('brain dump corner visibility', () => {
  it('shows on signed-in feature pages and stays off public, auth, and Brain Dump pages', () => {
    expect(shouldShowBrainDumpCorner('/timer', true)).toBe(true)
    expect(shouldShowBrainDumpCorner('/notes', true)).toBe(true)
    expect(shouldShowBrainDumpCorner('/notes/d/abc', true)).toBe(true)
    expect(shouldShowBrainDumpCorner('/timetable/calendar', true)).toBe(true)
    expect(shouldShowBrainDumpCorner('/dashboard', true)).toBe(true)
    expect(shouldShowBrainDumpCorner('/flashcards', true)).toBe(true)
    expect(shouldShowBrainDumpCorner('/study', true)).toBe(true)
    expect(shouldShowBrainDumpCorner('/check-in', true)).toBe(true)
    expect(shouldShowBrainDumpCorner('/reflection', true)).toBe(true)
    expect(shouldShowBrainDumpCorner('/performance', true)).toBe(true)
    expect(shouldShowBrainDumpCorner('/brain-dump', true)).toBe(false)
    expect(shouldShowBrainDumpCorner('/', true)).toBe(false)
    expect(shouldShowBrainDumpCorner('/login', true)).toBe(false)
    expect(shouldShowBrainDumpCorner('/signup', true)).toBe(false)
    expect(shouldShowBrainDumpCorner('/timer', false)).toBe(false)
    expect(isSignedInFeaturePath('/login')).toBe(false)
  })
})

describe('brain dump pending items', () => {
  it('keeps inbox thoughts and unfinished tasks, and leaves user text unchanged', () => {
    const items = [
      item({ id: '1', text: 'call mum' }),
      item({ id: '2', text: 'revise chapter 2', bucket: 'task', done: false }),
      item({ id: '3', text: 'already done', bucket: 'task', done: true }),
      item({ id: '4', text: 'saved note', bucket: 'note' }),
      item({ id: '5', text: 'gone', bucket: 'discarded' }),
    ]
    expect(pendingBrainItems(items).map((entry) => entry.text)).toEqual(['call mum', 'revise chapter 2'])
  })

  it('marks thoughts captured after the work session started', () => {
    const started = '2026-12-23T12:00:00.000Z'
    expect(capturedDuringSession(item({ id: '1', text: 'during', createdAt: '2026-12-23T12:04:00.000Z' }), started)).toBe(true)
    expect(capturedDuringSession(item({ id: '2', text: 'before', createdAt: '2026-12-23T11:50:00.000Z' }), started)).toBe(false)
  })
})

describe('post-pomodoro brain dump reminder', () => {
  it('opens only after a work session finishes with waiting items, once per run', () => {
    expect(workSessionJustFinished({ previousPhase: 'running', phase: 'finished', mode: 'work' })).toBe(true)
    expect(workSessionJustFinished({ previousPhase: 'running', phase: 'finished', mode: 'pause' })).toBe(false)
    expect(workSessionJustFinished({ previousPhase: 'running', phase: 'paused', mode: 'work' })).toBe(false)
    expect(
      shouldShowBrainDumpReminder({
        justFinished: true,
        runId: 'run-1',
        alreadyShown: false,
        pendingCount: 2,
      }),
    ).toBe(true)
    expect(
      shouldShowBrainDumpReminder({
        justFinished: true,
        runId: 'run-1',
        alreadyShown: false,
        pendingCount: 0,
      }),
    ).toBe(false)
    expect(
      shouldShowBrainDumpReminder({
        justFinished: true,
        runId: 'run-1',
        alreadyShown: true,
        pendingCount: 2,
      }),
    ).toBe(false)
    expect(
      shouldShowBrainDumpReminder({
        justFinished: false,
        runId: 'run-1',
        alreadyShown: false,
        pendingCount: 2,
      }),
    ).toBe(false)
  })

  it('remembers a shown run so the same finish does not open twice', () => {
    const storage = {
      data: {} as Record<string, string>,
      getItem(key: string) {
        return this.data[key] ?? null
      },
      setItem(key: string, value: string) {
        this.data[key] = value
      },
    }
    expect(reminderAlreadyShown(storage, 'run-1')).toBe(false)
    markReminderShown(storage, 'run-1')
    expect(reminderAlreadyShown(storage, 'run-1')).toBe(true)
    expect(reminderAlreadyShown(storage, 'run-2')).toBe(false)
  })
})
