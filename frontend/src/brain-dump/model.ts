/**
 * Brain dump rules that do not talk to the network.
 * Capture keeps one line of text. Sorting chooses a bucket later.
 */

export const MAX_TEXT_LENGTH = 2000
export const GUEST_STORAGE_KEY = 'focus.brain-dump.guest'
export const DRAFT_STORAGE_KEY = 'focus.brain-dump.draft'
export const GUEST_STORAGE_LABEL = 'Saved only on this device.'
export const OFFLINE_STORAGE_LABEL = 'Your account could not be reached. Saved only on this device.'
export const ACCOUNT_STORAGE_LABEL = 'Kept with your account.'
export const DEVICE_WILL_SYNC = 'Saved on this device. It will sync.'
export const CAPTURE_KEPT = 'That thought could not be saved. It is still in the box, so nothing was lost.'
export const UPDATE_KEPT = 'That change did not save. Your thought is back where it was.'
export const DEVICE_SAVE_FAILED = 'This browser could not store that thought. It is still in the box.'
export const TEXT_EMPTY = 'Write a thought first.'
export const TEXT_TOO_LONG = 'That thought is too long to keep. Try splitting it in two.'
export const TEXT_INVALID = 'That thought could not be saved.'

export const BRAIN_VIEWS = [
  { id: 'inbox', label: 'Inbox' },
  { id: 'task', label: 'Tasks' },
  { id: 'note', label: 'Saved as note' },
  { id: 'discarded', label: 'Trash' },
] as const

export type Bucket = (typeof BRAIN_VIEWS)[number]['id']
export type LiveBucket = 'inbox' | 'task' | 'note'
export type Mode = 'student' | 'guest' | 'offline'

export type BrainItem = {
  id: string
  text: string
  bucket: Bucket
  done: boolean
  noteDocumentId: string | null
  discardedFrom: LiveBucket | null
  createdAt: string
  updatedAt: string
}

export function isBucket(value: unknown): value is Bucket {
  return value === 'inbox' || value === 'task' || value === 'note' || value === 'discarded'
}

export function isLiveBucket(value: unknown): value is LiveBucket {
  return value === 'inbox' || value === 'task' || value === 'note'
}

export function storageLabel(mode: Mode): string {
  if (mode === 'student') return ACCOUNT_STORAGE_LABEL
  if (mode === 'offline') return OFFLINE_STORAGE_LABEL
  return GUEST_STORAGE_LABEL
}

/** “It will sync” is only for a signed-in account. Guests and signed-out people do not get that promise. */
export function deviceSaveNotice(mode: Mode, userId: string | null): string {
  if (mode !== 'guest' && userId) return DEVICE_WILL_SYNC
  return storageLabel(mode === 'student' ? 'offline' : mode)
}

export function parseThoughtText(value: string): { ok: true; text: string } | { ok: false; message: string } {
  const text = value.trim()
  if (text.length === 0) return { ok: false, message: TEXT_EMPTY }
  if (text.includes('\0')) return { ok: false, message: TEXT_INVALID }
  if ([...text].length > MAX_TEXT_LENGTH) return { ok: false, message: TEXT_TOO_LONG }
  return { ok: true, text }
}

export function emptyCopy(bucket: Bucket): { title: string; detail: string } {
  switch (bucket) {
    case 'inbox':
      return {
        title: 'Your head is clear',
        detail: 'When a thought shows up, put it here. You can sort it later.',
      }
    case 'task':
      return {
        title: 'No tasks yet',
        detail: 'Turn a thought into a task when you want a checkbox for it.',
      }
    case 'note':
      return {
        title: 'Nothing saved as a note',
        detail: 'Saving a thought as a note keeps the words without turning them into a task.',
      }
    case 'discarded':
      return {
        title: 'Trash is empty',
        detail: 'Discarded thoughts wait here until you restore them or delete them.',
      }
  }
}

export function relativeTime(iso: string, nowMs: number): string {
  const then = Date.parse(iso)
  if (Number.isNaN(then)) return 'just now'
  const seconds = Math.round((nowMs - then) / 1000)
  if (seconds < 45) return 'just now'
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return minutes === 1 ? '1 min ago' : `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return hours === 1 ? '1 hour ago' : `${hours} hours ago`
  const days = Math.round(hours / 24)
  if (days === 1) return 'yesterday'
  if (days < 7) return `${days} days ago`
  return new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' }).format(new Date(then))
}

export function itemsInBucket(items: readonly BrainItem[], bucket: Bucket): BrainItem[] {
  return items.filter((item) => item.bucket === bucket).sort(byNewest)
}

export function captureThought(
  items: readonly BrainItem[],
  text: string,
  now: string,
  id: string,
): { ok: true; items: BrainItem[]; item: BrainItem } | { ok: false; message: string; items: BrainItem[] } {
  const parsed = parseThoughtText(text)
  if (!parsed.ok) return { ok: false, message: parsed.message, items: [...items] }
  const item: BrainItem = {
    id,
    text: parsed.text,
    bucket: 'inbox',
    done: false,
    noteDocumentId: null,
    discardedFrom: null,
    createdAt: now,
    updatedAt: now,
  }
  return { ok: true, item, items: [...items, item].sort(byNewest) }
}

export function sortThought(
  items: readonly BrainItem[],
  id: string,
  bucket: Bucket,
  now: string,
):
  | { ok: true; items: BrainItem[]; item: BrainItem; previous: BrainItem }
  | { ok: false; message: string; items: BrainItem[] } {
  const current = items.find((item) => item.id === id)
  if (!current) return { ok: false, message: 'That thought is no longer in the list.', items: [...items] }
  const next = applyBucket(current, bucket, now)
  return {
    ok: true,
    item: next,
    previous: current,
    items: items.map((item) => (item.id === id ? next : item)).sort(byNewest),
  }
}

export function undoDiscard(
  items: readonly BrainItem[],
  id: string,
  now: string,
):
  | { ok: true; items: BrainItem[]; item: BrainItem; previous: BrainItem }
  | { ok: false; message: string; items: BrainItem[] } {
  const current = items.find((item) => item.id === id)
  if (!current || current.bucket !== 'discarded') {
    return { ok: false, message: 'That thought is no longer in Trash.', items: [...items] }
  }
  return sortThought(items, id, current.discardedFrom ?? 'inbox', now)
}

export function editThought(
  items: readonly BrainItem[],
  id: string,
  text: string,
  now: string,
): { ok: true; items: BrainItem[]; item: BrainItem } | { ok: false; message: string; items: BrainItem[] } {
  const parsed = parseThoughtText(text)
  if (!parsed.ok) return { ok: false, message: parsed.message, items: [...items] }
  const current = items.find((item) => item.id === id)
  if (!current) return { ok: false, message: 'That thought is no longer in the list.', items: [...items] }
  const next: BrainItem = { ...current, text: parsed.text, updatedAt: now }
  return { ok: true, item: next, items: items.map((item) => (item.id === id ? next : item)) }
}

export function setTaskDone(
  items: readonly BrainItem[],
  id: string,
  done: boolean,
  now: string,
): { ok: true; items: BrainItem[]; item: BrainItem } | { ok: false; message: string; items: BrainItem[] } {
  const current = items.find((item) => item.id === id)
  if (!current || current.bucket !== 'task') {
    return { ok: false, message: 'Only a task can be marked done.', items: [...items] }
  }
  const next: BrainItem = { ...current, done, updatedAt: now }
  return { ok: true, item: next, items: items.map((item) => (item.id === id ? next : item)) }
}

export function removeThought(items: readonly BrainItem[], id: string): BrainItem[] {
  return items.filter((item) => item.id !== id)
}

/** If the box is still empty, put the failed thought back in it. Otherwise hold it on screen. */
export function recoverFailedCapture(currentField: string, failedText: string): { field: string; held: string | null } {
  if (currentField.trim().length === 0) return { field: failedText, held: null }
  return { field: currentField, held: failedText }
}

/** Clear the draft only when the user has not already started the next thought. */
export function draftAfterSuccess(currentDraft: string, capturedText: string): string {
  return currentDraft.trim() === capturedText ? '' : currentDraft
}

function applyBucket(item: BrainItem, bucket: Bucket, now: string): BrainItem {
  let discardedFrom = item.discardedFrom
  if (bucket === 'discarded') {
    if (item.bucket !== 'discarded' && isLiveBucket(item.bucket)) discardedFrom = item.bucket
  } else {
    discardedFrom = null
  }
  return {
    ...item,
    bucket,
    done: bucket === 'task' ? item.done : false,
    discardedFrom,
    updatedAt: now,
  }
}

function byNewest(left: BrainItem, right: BrainItem): number {
  if (left.createdAt !== right.createdAt) return left.createdAt < right.createdAt ? 1 : -1
  return left.id < right.id ? 1 : left.id > right.id ? -1 : 0
}
