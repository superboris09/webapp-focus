import { rememberDeviceUser } from '../device/deviceCopy'
import type { CreateBody, ItemResult, PatchBody } from './actions'
import {
  CAPTURE_KEPT,
  UPDATE_KEPT,
  isBucket,
  isLiveBucket,
  type BrainItem,
  type Mode,
} from './model'

const TIMEOUT_MS = 20_000
export const BRAIN_DUMP_CHANGED = 'focus-brain-dump-changed'
export const BRAIN_DUMP_DRAFT = 'focus-brain-dump-draft'
const UNREACHABLE = 'The server could not be reached. Nothing was lost.'

export function notifyBrainDumpChanged(): void {
  window.dispatchEvent(new Event(BRAIN_DUMP_CHANGED))
}

export function notifyBrainDumpDraft(): void {
  window.dispatchEvent(new Event(BRAIN_DUMP_DRAFT))
}

export async function readMode(): Promise<Mode> {
  try {
    const response = await fetch('/api/me', {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (response.ok) {
      await rememberSignedInUser(response)
      return 'student'
    }
    if (response.status === 401) return 'guest'
    return 'offline'
  } catch {
    return 'offline'
  }
}

export async function listBrainItems(): Promise<
  { ok: true; items: BrainItem[] } | { ok: false; status: number; message: string }
> {
  const result = await request('/api/brain-dump', { method: 'GET' })
  if (!result.ok) return result
  const items = parseList(result.body)
  if (!items) return { ok: false, status: result.status, message: 'Your thoughts could not be loaded. Nothing was changed.' }
  return { ok: true, items }
}

export async function createBrainItem(body: CreateBody): Promise<ItemResult> {
  const result = await request('/api/brain-dump', { method: 'POST', json: body })
  if (!result.ok) return { ok: false, message: result.message || CAPTURE_KEPT }
  const item = parseBrainItem(result.body)
  if (!item) return { ok: false, message: CAPTURE_KEPT }
  const kept = isRecord(result.body) && result.body.kept === true
  return { ok: true, item, kept }
}

export async function updateBrainItem(id: string, patch: PatchBody): Promise<ItemResult> {
  const result = await request(`/api/brain-dump/${encodeURIComponent(id)}`, { method: 'PATCH', json: patch })
  if (!result.ok) return { ok: false, message: result.message || UPDATE_KEPT }
  const item = parseBrainItem(result.body)
  if (!item) return { ok: false, message: UPDATE_KEPT }
  return { ok: true, item }
}

export async function deleteBrainItem(id: string): Promise<{ ok: true } | { ok: false; message: string }> {
  const result = await request(`/api/brain-dump/${encodeURIComponent(id)}`, { method: 'DELETE' })
  if (!result.ok) return { ok: false, message: result.message || UPDATE_KEPT }
  return { ok: true }
}

export function parseBrainItem(value: unknown): BrainItem | null {
  if (!isRecord(value)) return null
  if (typeof value.id !== 'string' || typeof value.text !== 'string' || !isBucket(value.bucket)) return null
  if (typeof value.createdAt !== 'string' || typeof value.updatedAt !== 'string') return null
  if (value.discardedFrom !== null && !isLiveBucket(value.discardedFrom)) return null
  if (value.noteDocumentId !== null && typeof value.noteDocumentId !== 'string') return null
  return {
    id: value.id,
    text: value.text,
    bucket: value.bucket,
    done: value.done === true,
    noteDocumentId: typeof value.noteDocumentId === 'string' ? value.noteDocumentId : null,
    discardedFrom: isLiveBucket(value.discardedFrom) ? value.discardedFrom : null,
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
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

function parseList(body: unknown): BrainItem[] | null {
  if (!isRecord(body) || !Array.isArray(body.items)) return null
  const items: BrainItem[] = []
  for (const entry of body.items) {
    const item = parseBrainItem(entry)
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

async function rememberSignedInUser(response: Response): Promise<void> {
  try {
    const body: unknown = await response.json()
    if (!isRecord(body) || typeof body.id !== 'string' || body.id.length === 0) return
    if (typeof localStorage === 'undefined') return
    rememberDeviceUser(localStorage, body.id)
  } catch {
    /* the next signed-in page can record the account */
  }
}
