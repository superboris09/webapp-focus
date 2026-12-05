import { isEnergy, isMood } from '../check-in/model'
import { type ReflectionView, type WeekSummary } from './domain'
import { LOAD_FAILED, SAVE_FAILED } from './present'

const TIMEOUT_MS = 20_000
const UNREACHABLE = 'The server could not be reached. Your writing is still on this page.'

export async function fetchWeek(
  weekStart: string,
  timeZone: string,
): Promise<{ ok: true; summary: WeekSummary } | { ok: false; status: number; message: string }> {
  const params = new URLSearchParams({ weekStart, timeZone })
  const result = await request(`/api/weekly-reflection?${params.toString()}`, { method: 'GET' })
  if (!result.ok) return { ok: false, status: result.status, message: result.message || LOAD_FAILED }
  const summary = parseSummary(result.body)
  if (!summary) return { ok: false, status: result.status, message: LOAD_FAILED }
  return { ok: true, summary }
}

export async function saveReflection(body: {
  weekStart: string
  timeZone: string
  wentWell: string
  wasHard: string
  tryNext: string
  focusTaskIds: string[]
  keepNewer?: boolean
  updatedAt?: string
}): Promise<{ ok: true; reflection: ReflectionView & { kept: boolean } } | { ok: false; status: number; message: string }> {
  const result = await request('/api/weekly-reflection', { method: 'PUT', json: body })
  if (!result.ok) return { ok: false, status: result.status, message: result.message || SAVE_FAILED }
  const reflection = parseReflection(result.body)
  if (!reflection) return { ok: false, status: 0, message: SAVE_FAILED }
  return { ok: true, reflection }
}

export function parseSummary(value: unknown): WeekSummary | null {
  if (!isRecord(value)) return null
  if (typeof value.weekStart !== 'string' || typeof value.weekEnd !== 'string') return null
  if (typeof value.timeZone !== 'string' || typeof value.sentence !== 'string') return null
  if (typeof value.quiet !== 'boolean' || typeof value.lowWeek !== 'boolean') return null
  if (!Array.isArray(value.days)) return null
  const days = value.days.map(parseDay).filter((day): day is { date: string; label: string } => day !== null)
  if (days.length !== value.days.length || days.length !== 7) return null
  const focus = parseFocus(value.focus)
  const brainDump = parseBrain(value.brainDump)
  const checkIn = parseCheckIn(value.checkIn)
  const notes = parseNotes(value.notes)
  if (!focus || !brainDump || !checkIn || !notes) return null
  const reflection = value.reflection === null ? null : parseReflection(value.reflection)
  if (value.reflection !== null && !reflection) return null
  return {
    weekStart: value.weekStart,
    weekEnd: value.weekEnd,
    timeZone: value.timeZone,
    days,
    sentence: value.sentence,
    quiet: value.quiet,
    lowWeek: value.lowWeek,
    focus,
    brainDump,
    checkIn,
    notes,
    reflection,
  }
}

async function request(
  path: string,
  init: { method: string; json?: unknown },
): Promise<{ ok: true; status: number; body: unknown } | { ok: false; status: number; message: string }> {
  let response: Response
  try {
    response = await fetch(path, {
      method: init.method,
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        ...(init.json !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: init.json !== undefined ? JSON.stringify(init.json) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  } catch {
    return { ok: false, status: 0, message: UNREACHABLE }
  }
  const body = await readJson(response)
  if (response.ok) return { ok: true, status: response.status, body }
  return {
    ok: false,
    status: response.status,
    message: messageOf(body) || (response.status === 401 ? 'Sign in to continue.' : UNREACHABLE),
  }
}

function parseFocus(value: unknown): WeekSummary['focus'] | null {
  if (!isRecord(value)) return null
  const sessionsCompleted = whole(value.sessionsCompleted)
  const totalSeconds = whole(value.totalSeconds)
  if (sessionsCompleted === null || totalSeconds === null || !Array.isArray(value.days)) return null
  const days = []
  for (const entry of value.days) {
    if (!isRecord(entry)) return null
    const seconds = whole(entry.seconds)
    const sessions = whole(entry.sessions)
    if (typeof entry.date !== 'string' || typeof entry.label !== 'string' || seconds === null || sessions === null) {
      return null
    }
    days.push({ date: entry.date, label: entry.label, seconds, sessions })
  }
  let bestDay: WeekSummary['focus']['bestDay'] = null
  if (value.bestDay !== null) {
    if (!isRecord(value.bestDay)) return null
    const seconds = whole(value.bestDay.seconds)
    if (typeof value.bestDay.date !== 'string' || typeof value.bestDay.label !== 'string' || seconds === null) return null
    bestDay = { date: value.bestDay.date, label: value.bestDay.label, seconds }
  }
  return { sessionsCompleted, totalSeconds, bestDay, days }
}

function parseBrain(value: unknown): WeekSummary['brainDump'] | null {
  if (!isRecord(value) || !Array.isArray(value.openTasks)) return null
  const thoughtsCaptured = whole(value.thoughtsCaptured)
  const tasksCreated = whole(value.tasksCreated)
  const tasksCompleted = whole(value.tasksCompleted)
  const notesSaved = whole(value.notesSaved)
  const openTaskCount = whole(value.openTaskCount)
  if (
    thoughtsCaptured === null ||
    tasksCreated === null ||
    tasksCompleted === null ||
    notesSaved === null ||
    openTaskCount === null
  ) {
    return null
  }
  const openTasks = []
  for (const entry of value.openTasks) {
    if (!isRecord(entry) || typeof entry.id !== 'string' || typeof entry.text !== 'string') return null
    openTasks.push({ id: entry.id, text: entry.text })
  }
  return { thoughtsCaptured, tasksCreated, tasksCompleted, notesSaved, openTaskCount, openTasks }
}

function parseCheckIn(value: unknown): WeekSummary['checkIn'] | null {
  if (!isRecord(value) || !isRecord(value.distribution) || !Array.isArray(value.items) || !Array.isArray(value.sessionsByEnergy)) {
    return null
  }
  const total = whole(value.total)
  const low = whole(value.distribution.low)
  const okay = whole(value.distribution.okay)
  const great = whole(value.distribution.great)
  if (total === null || low === null || okay === null || great === null) return null
  let highest: WeekSummary['checkIn']['highest'] = null
  if (value.highest !== null) {
    if (!isRecord(value.highest) || !isEnergy(value.highest.energy)) return null
    if (typeof value.highest.label !== 'string' || typeof value.highest.when !== 'string') return null
    highest = { energy: value.highest.energy, label: value.highest.label, when: value.highest.when }
  }
  const items = []
  for (const entry of value.items) {
    const item = parseCheckInItem(entry)
    if (!item) return null
    items.push(item)
  }
  const sessionsByEnergy = []
  for (const entry of value.sessionsByEnergy) {
    if (!isRecord(entry) || !isEnergy(entry.energy) || typeof entry.label !== 'string') return null
    const sessions = whole(entry.sessions)
    if (sessions === null) return null
    sessionsByEnergy.push({ energy: entry.energy, label: entry.label, sessions })
  }
  return { total, distribution: { low, okay, great }, highest, items, sessionsByEnergy }
}

function parseCheckInItem(value: unknown): WeekSummary['checkIn']['items'][number] | null {
  if (!isRecord(value) || !isEnergy(value.energy)) return null
  if (typeof value.id !== 'string' || typeof value.energyLabel !== 'string' || typeof value.createdAt !== 'string') return null
  if (typeof value.dayLabel !== 'string') return null
  if (value.mood !== null && !isMood(value.mood)) return null
  if (value.moodLabel !== null && typeof value.moodLabel !== 'string') return null
  if (value.note !== null && typeof value.note !== 'string') return null
  return {
    id: value.id,
    energy: value.energy,
    energyLabel: value.energyLabel,
    mood: isMood(value.mood) ? value.mood : null,
    moodLabel: typeof value.moodLabel === 'string' ? value.moodLabel : null,
    note: typeof value.note === 'string' ? value.note : null,
    createdAt: value.createdAt,
    dayLabel: value.dayLabel,
  }
}

function parseNotes(value: unknown): WeekSummary['notes'] | null {
  if (!isRecord(value) || typeof value.available !== 'boolean') return null
  if (!value.available) {
    if (value.reason !== 'guest' && value.reason !== 'unavailable') return null
    return { available: false, reason: value.reason }
  }
  const count = whole(value.count)
  if (count === null || !Array.isArray(value.created)) return null
  const created = []
  for (const entry of value.created) {
    if (!isRecord(entry) || typeof entry.id !== 'string' || typeof entry.name !== 'string' || typeof entry.createdAt !== 'string') {
      return null
    }
    created.push({ id: entry.id, name: entry.name, createdAt: entry.createdAt })
  }
  return { available: true, count, created }
}

function parseReflection(value: unknown): (ReflectionView & { kept: boolean; focusTasks: Array<{ id: string; text: string | null }> }) | null {
  if (!isRecord(value)) return null
  if (typeof value.weekStart !== 'string' || typeof value.createdAt !== 'string' || typeof value.updatedAt !== 'string') {
    return null
  }
  if (!nullableText(value.wentWell) || !nullableText(value.wasHard) || !nullableText(value.tryNext)) return null
  if (!Array.isArray(value.focusTaskIds) || !value.focusTaskIds.every((id) => typeof id === 'string')) return null
  const focusTasks = Array.isArray(value.focusTasks)
    ? value.focusTasks.flatMap((entry) => {
        if (!isRecord(entry) || typeof entry.id !== 'string') return []
        if (entry.text !== null && typeof entry.text !== 'string') return []
        return [{ id: entry.id, text: typeof entry.text === 'string' ? entry.text : null }]
      })
    : value.focusTaskIds.map((id) => ({ id: id as string, text: null }))
  return {
    weekStart: value.weekStart,
    wentWell: value.wentWell as string | null,
    wasHard: value.wasHard as string | null,
    tryNext: value.tryNext as string | null,
    focusTaskIds: value.focusTaskIds as string[],
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
    kept: value.kept === true,
    focusTasks,
  }
}

function parseDay(value: unknown): { date: string; label: string } | null {
  if (!isRecord(value) || typeof value.date !== 'string' || typeof value.label !== 'string') return null
  return { date: value.date, label: value.label }
}

function nullableText(value: unknown): value is string | null {
  return value === null || typeof value === 'string'
}

function whole(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) return null
  return value
}

function messageOf(body: unknown): string {
  if (!isRecord(body) || typeof body.message !== 'string') return ''
  return body.message
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return (await response.json()) as unknown
  } catch {
    return null
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
