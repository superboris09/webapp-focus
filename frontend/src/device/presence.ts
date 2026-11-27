import { rememberedDeviceUser, rememberDeviceUser, type DeviceStorage } from './session'

const TIMEOUT_MS = 15_000

export type Presence =
  | { mode: 'student'; userId: string }
  | { mode: 'guest'; userId: null }
  | { mode: 'offline'; userId: string | null }

/**
 * Who this page may treat as the current person.
 * A signed-in id comes only from the account response.
 * Signed out is guest, with no account id.
 * If the account cannot be reached, the last signed-in id can label a local copy,
 * but a response that does not name an account does not borrow that id.
 */
export async function readPresence(storage: DeviceStorage): Promise<Presence> {
  try {
    const response = await fetch('/api/me', {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (response.status === 401) return { mode: 'guest', userId: null }
    if (!response.ok) return { mode: 'offline', userId: rememberedDeviceUser(storage) }
    const id = idFrom(await readBody(response))
    if (!id) return { mode: 'offline', userId: null }
    rememberDeviceUser(storage, id)
    return { mode: 'student', userId: id }
  } catch {
    return { mode: 'offline', userId: rememberedDeviceUser(storage) }
  }
}

function idFrom(body: unknown): string | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null
  const id = (body as { id?: unknown }).id
  if (typeof id !== 'string' || id.length === 0 || id === 'guest') return null
  return id
}

async function readBody(response: Response): Promise<unknown> {
  try {
    return (await response.json()) as unknown
  } catch {
    return null
  }
}
