/**
 * Check-in shapes and the checks every write must pass before SQL runs.
 * Energy is required. Mood and the note are optional. Nothing here touches the database.
 */

export const MAX_NOTE_LENGTH = 280

export const ENERGY_REQUIRED = 'Choose low, okay, or great.'
export const MOOD_INVALID = 'Choose a mood from the list, or leave it blank.'
export const NOTE_TOO_LONG = 'That note is a bit long. A short line is enough.'
export const NOTE_INVALID = 'That note could not be saved.'
export const CHECK_IN_INVALID = 'That check-in could not be saved.'

export const ENERGIES = ['low', 'okay', 'great'] as const
export type Energy = (typeof ENERGIES)[number]

export const MOODS = ['calm', 'steady', 'restless', 'tired', 'unsure'] as const
export type Mood = (typeof MOODS)[number]

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const TIMESTAMP_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/
const EARLIEST_MS = Date.parse('2000-01-01T00:00:00.000Z')

export type SaveInput = {
  id: string | null
  energy: Energy
  mood: Mood | null
  note: string | null
  createdAt: string | null
  /** When the device copy was last edited. Absent on a live save, which uses the server clock. */
  updatedAt: string | null
  /**
   * Phone clock at the moment of this send. Required together with updatedAt.
   * Clients must refresh sentAt on every send, including a retry.
   * A sentAt earlier than updatedAt is rejected.
   */
  sentAt: string | null
}

export function isEnergy(value: unknown): value is Energy {
  return value === 'low' || value === 'okay' || value === 'great'
}

export function isMood(value: unknown): value is Mood {
  return value === 'calm' || value === 'steady' || value === 'restless' || value === 'tired' || value === 'unsure'
}

export function isUuid(value: string): boolean {
  return UUID_RE.test(value)
}

export function parseNote(value: unknown): { ok: true; note: string | null } | { ok: false; message: string } {
  if (value === null || value === undefined) return { ok: true, note: null }
  if (typeof value !== 'string') return { ok: false, message: NOTE_INVALID }
  const note = value.trim()
  if (note.length === 0) return { ok: true, note: null }
  if (note.includes('\0')) return { ok: false, message: NOTE_INVALID }
  if ([...note].length > MAX_NOTE_LENGTH) return { ok: false, message: NOTE_TOO_LONG }
  return { ok: true, note }
}

/** A real UTC time, including one far in the future. The service corrects and clamps it. */
export function parseTimestamp(value: string): string | null {
  if (!TIMESTAMP_RE.test(value)) return null
  const parsed = Date.parse(value)
  if (Number.isNaN(parsed) || parsed < EARLIEST_MS) return null
  return new Date(parsed).toISOString()
}

/**
 * Bring a corrected device time back to the server clock.
 * The result is `Date.toISOString()`, so it can be compared as text.
 */
export function clampToServerNow(ms: number, nowMs: number): string {
  if (!Number.isFinite(ms) || ms > nowMs) return new Date(nowMs).toISOString()
  return new Date(ms).toISOString()
}

export function parseSave(body: unknown): { ok: true; value: SaveInput } | { ok: false; message: string } {
  if (!isRecord(body)) return { ok: false, message: CHECK_IN_INVALID }
  if (!Object.hasOwn(body, 'energy') || !isEnergy(body.energy)) {
    return { ok: false, message: ENERGY_REQUIRED }
  }

  let mood: Mood | null = null
  if (Object.hasOwn(body, 'mood') && body.mood !== null) {
    if (!isMood(body.mood)) return { ok: false, message: MOOD_INVALID }
    mood = body.mood
  }

  const note = parseNote(Object.hasOwn(body, 'note') ? body.note : null)
  if (!note.ok) return note

  let id: string | null = null
  if (Object.hasOwn(body, 'id')) {
    if (typeof body.id !== 'string' || !isUuid(body.id)) return { ok: false, message: CHECK_IN_INVALID }
    id = body.id.toLowerCase()
  }

  let createdAt: string | null = null
  if (Object.hasOwn(body, 'createdAt') && body.createdAt !== null) {
    if (typeof body.createdAt !== 'string') return { ok: false, message: CHECK_IN_INVALID }
    createdAt = parseTimestamp(body.createdAt)
    if (createdAt === null) return { ok: false, message: CHECK_IN_INVALID }
  }

  const updatedAt = readTimestamp(body, 'updatedAt')
  if (!updatedAt.ok) return updatedAt
  const sentAt = readTimestamp(body, 'sentAt')
  if (!sentAt.ok) return sentAt
  // An edit time needs the phone's clock from this send. Both values are
  // normalised ISO-8601 UTC, so text order is time order.
  if (updatedAt.value !== null && sentAt.value === null) return { ok: false, message: CHECK_IN_INVALID }
  if (updatedAt.value !== null && sentAt.value !== null && sentAt.value < updatedAt.value) {
    return { ok: false, message: CHECK_IN_INVALID }
  }

  return {
    ok: true,
    value: { id, energy: body.energy, mood, note: note.note, createdAt, updatedAt: updatedAt.value, sentAt: sentAt.value },
  }
}

function readTimestamp(
  body: Record<string, unknown>,
  key: 'updatedAt' | 'sentAt',
): { ok: true; value: string | null } | { ok: false; message: string } {
  if (!Object.hasOwn(body, key) || body[key] === null || body[key] === undefined) return { ok: true, value: null }
  if (typeof body[key] !== 'string') return { ok: false, message: CHECK_IN_INVALID }
  const parsed = parseTimestamp(body[key])
  if (parsed === null) return { ok: false, message: CHECK_IN_INVALID }
  return { ok: true, value: parsed }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
