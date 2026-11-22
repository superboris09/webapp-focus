/**
 * Brain dump shapes and the checks every write must pass before SQL runs.
 * A thought is plain text. Sorting chooses a bucket. Nothing here touches the database.
 */

export const MAX_TEXT_LENGTH = 2000

export const TEXT_EMPTY = 'Write a thought first.'
export const TEXT_TOO_LONG = 'That thought is too long to keep. Try splitting it in two.'
export const TEXT_INVALID = 'That thought could not be saved.'
export const BUCKET_INVALID = 'Choose inbox, task, note, or trash.'
export const DONE_INVALID = 'Done needs to be yes or no.'
export const DONE_ONLY_TASK = 'Only a task can be marked done.'
export const PATCH_EMPTY = 'Nothing to update.'
export const NOTE_FAILED = 'That thought could not be saved as a note. It is still in your inbox.'

export const BUCKETS = ['inbox', 'task', 'note', 'discarded'] as const
export type Bucket = (typeof BUCKETS)[number]

export const LIVE_BUCKETS = ['inbox', 'task', 'note'] as const
export type LiveBucket = (typeof LIVE_BUCKETS)[number]

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const TIMESTAMP_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/
const EARLIEST_MS = Date.parse('2000-01-01T00:00:00.000Z')
const FUTURE_SKEW_MS = 5 * 60 * 1000

export type CreateInput = {
  id: string | null
  text: string
  bucket: Bucket
  done: boolean
  createdAt: string | null
  /** Set when a device copy is being offered. Absent on a normal capture. */
  updatedAt: string | null
  discardedFrom: LiveBucket | null
}

export type PatchInput = {
  text?: string
  bucket?: Bucket
  done?: boolean
}

export function isBucket(value: unknown): value is Bucket {
  return value === 'inbox' || value === 'task' || value === 'note' || value === 'discarded'
}

export function isLiveBucket(value: unknown): value is LiveBucket {
  return value === 'inbox' || value === 'task' || value === 'note'
}

export function isUuid(value: string): boolean {
  return UUID_RE.test(value)
}

export function parseThoughtText(value: unknown): { ok: true; text: string } | { ok: false; message: string } {
  if (typeof value !== 'string') return { ok: false, message: TEXT_EMPTY }
  const text = value.trim()
  if (text.length === 0) return { ok: false, message: TEXT_EMPTY }
  if (text.includes('\0')) return { ok: false, message: TEXT_INVALID }
  if ([...text].length > MAX_TEXT_LENGTH) return { ok: false, message: TEXT_TOO_LONG }
  return { ok: true, text }
}

export function parseTimestamp(value: string, nowMs: number): string | null {
  if (!TIMESTAMP_RE.test(value)) return null
  const parsed = Date.parse(value)
  if (Number.isNaN(parsed) || parsed < EARLIEST_MS || parsed > nowMs + FUTURE_SKEW_MS) return null
  return new Date(parsed).toISOString()
}

export function parseCreate(
  body: unknown,
  nowMs: number,
): { ok: true; value: CreateInput } | { ok: false; message: string } {
  if (!isRecord(body) || !Object.hasOwn(body, 'text')) return { ok: false, message: TEXT_INVALID }
  const text = parseThoughtText(body.text)
  if (!text.ok) return text

  let bucket: Bucket = 'inbox'
  if (Object.hasOwn(body, 'bucket')) {
    if (!isBucket(body.bucket)) return { ok: false, message: BUCKET_INVALID }
    bucket = body.bucket
  }

  let done = false
  if (Object.hasOwn(body, 'done')) {
    if (typeof body.done !== 'boolean') return { ok: false, message: DONE_INVALID }
    done = body.done
  }
  if (done && bucket !== 'task') return { ok: false, message: DONE_ONLY_TASK }
  if (bucket !== 'task') done = false

  let id: string | null = null
  if (Object.hasOwn(body, 'id')) {
    if (typeof body.id !== 'string' || !isUuid(body.id)) return { ok: false, message: TEXT_INVALID }
    id = body.id.toLowerCase()
  }

  let createdAt: string | null = null
  if (Object.hasOwn(body, 'createdAt')) {
    if (typeof body.createdAt !== 'string') return { ok: false, message: TEXT_INVALID }
    createdAt = parseTimestamp(body.createdAt, nowMs)
    if (createdAt === null) return { ok: false, message: TEXT_INVALID }
  }

  let updatedAt: string | null = null
  if (Object.hasOwn(body, 'updatedAt') && body.updatedAt !== null && body.updatedAt !== undefined) {
    if (typeof body.updatedAt !== 'string') return { ok: false, message: TEXT_INVALID }
    updatedAt = parseTimestamp(body.updatedAt, nowMs)
    if (updatedAt === null) return { ok: false, message: TEXT_INVALID }
  }

  let discardedFrom: LiveBucket | null = null
  if (bucket === 'discarded') {
    discardedFrom = 'inbox'
    if (Object.hasOwn(body, 'discardedFrom') && body.discardedFrom !== null) {
      if (!isLiveBucket(body.discardedFrom)) return { ok: false, message: TEXT_INVALID }
      discardedFrom = body.discardedFrom
    }
  }

  return { ok: true, value: { id, text: text.text, bucket, done, createdAt, updatedAt, discardedFrom } }
}

export function parsePatch(body: unknown): { ok: true; value: PatchInput } | { ok: false; message: string } {
  if (!isRecord(body)) return { ok: false, message: PATCH_EMPTY }
  const value: PatchInput = {}
  let any = false
  if (Object.hasOwn(body, 'text')) {
    const text = parseThoughtText(body.text)
    if (!text.ok) return text
    value.text = text.text
    any = true
  }
  if (Object.hasOwn(body, 'bucket')) {
    if (!isBucket(body.bucket)) return { ok: false, message: BUCKET_INVALID }
    value.bucket = body.bucket
    any = true
  }
  if (Object.hasOwn(body, 'done')) {
    if (typeof body.done !== 'boolean') return { ok: false, message: DONE_INVALID }
    value.done = body.done
    any = true
  }
  if (!any) return { ok: false, message: PATCH_EMPTY }
  return { ok: true, value }
}

/** A calm file name for the markdown note created from a thought. */
export function noteFilename(text: string): string {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? ''
  const cleaned = firstLine
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ')
  const base = [...cleaned].slice(0, 48).join('').trim()
  return `${base.length > 0 ? base : 'Thought'}.md`
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
