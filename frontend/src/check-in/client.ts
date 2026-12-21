import { liveCheckInBody, type PhoneCheckInBody, type PhonePostResult } from './deviceQueue'
import { isEnergy, isMood, type CheckIn } from './model'

const TIMEOUT_MS = 20_000
const UNREACHABLE = 'The server could not be reached. Nothing was lost.'

export async function listCheckIns(): Promise<
  { ok: true; items: CheckIn[] } | { ok: false; status: number; message: string }
> {
  const result = await request('/api/check-ins', { method: 'GET' })
  if (!result.ok) return result
  const items = parseList(result.body)
  if (!items) return { ok: false, status: result.status, message: 'Your check-ins could not be loaded. Nothing was changed.' }
  return { ok: true, items }
}

export async function saveCheckIn(checkIn: CheckIn): Promise<
  { ok: true; checkIn: CheckIn } | { ok: false; message: string }
> {
  const result = await request('/api/check-ins', { method: 'POST', json: liveCheckInBody(checkIn) })
  if (!result.ok) return { ok: false, message: result.message || UNREACHABLE }
  const saved = parseCheckIn(result.body)
  if (!saved) return { ok: false, message: 'That check-in could not be saved. It is still on this page.' }
  return { ok: true, checkIn: saved }
}

/** A copy that already lives on this device. The body names the version it was based on. */
export async function savePhoneCheckIn(body: PhoneCheckInBody): Promise<PhonePostResult> {
  const result = await request('/api/check-ins', { method: 'POST', json: body })
  if (result.ok) {
    const saved = parseCheckIn(result.body)
    if (!saved) return { ok: false, status: result.status, code: null, item: null }
    return { ok: true, checkIn: saved }
  }
  return {
    ok: false,
    status: result.status,
    code: errorCode(result.body),
    item: itemOf(result.body),
  }
}

export function parseCheckIn(value: unknown): CheckIn | null {
  if (!isRecord(value)) return null
  if (typeof value.id !== 'string' || !isEnergy(value.energy)) return null
  if (typeof value.createdAt !== 'string') return null
  if (value.mood !== null && !isMood(value.mood)) return null
  if (value.note !== null && typeof value.note !== 'string') return null
  const updatedAt = realTime(value.updatedAt)
  return {
    id: value.id,
    energy: value.energy,
    mood: isMood(value.mood) ? value.mood : null,
    note: typeof value.note === 'string' && value.note.trim().length > 0 ? value.note : null,
    createdAt: value.createdAt,
    ...(updatedAt ? { updatedAt } : {}),
    ...(typeof value.moduleId === 'string' ? { moduleId: value.moduleId } : {}),
    ...(typeof value.taskId === 'string' ? { taskId: value.taskId } : {}),
  }
}

async function request(
  path: string,
  init: { method: string; json?: unknown },
): Promise<{ ok: true; status: number; body: unknown } | { ok: false; status: number; message: string; body: unknown }> {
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
    return { ok: false, status: 0, message: UNREACHABLE, body: null }
  }
  const body = await readJson(response)
  if (response.ok) return { ok: true, status: response.status, body }
  return {
    ok: false,
    status: response.status,
    message: messageOf(body) || (response.status === 401 ? 'Sign in to continue.' : UNREACHABLE),
    body,
  }
}

function parseList(body: unknown): CheckIn[] | null {
  if (!isRecord(body) || !Array.isArray(body.items)) return null
  const items: CheckIn[] = []
  for (const entry of body.items) {
    const item = parseCheckIn(entry)
    if (!item) return null
    items.push(item)
  }
  return items
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return (await response.json()) as unknown
  } catch {
    return null
  }
}

function messageOf(body: unknown): string {
  if (!isRecord(body) || typeof body.message !== 'string') return ''
  return body.message
}

function errorCode(body: unknown): string | null {
  if (!isRecord(body) || typeof body.error !== 'string' || body.error.length === 0) return null
  return body.error
}

function itemOf(body: unknown): CheckIn | null {
  if (!isRecord(body)) return null
  return parseCheckIn(body.item)
}

function realTime(value: unknown): string | null {
  if (typeof value !== 'string' || value.length === 0) return null
  const parsed = Date.parse(value)
  if (!Number.isFinite(parsed)) return null
  return new Date(parsed).toISOString()
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
