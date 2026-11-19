import { parseStoredSettings, type Settings, type StoredSettings } from './model'

const TIMEOUT_MS = 8_000

export async function fetchSettings(): Promise<{ ok: true; settings: StoredSettings } | { ok: false }> {
  const result = await request('/api/transition-warnings', { method: 'GET' })
  if (!result.ok) return { ok: false }
  const settings = parseStoredSettings(result.body)
  if (!settings) return { ok: false }
  return { ok: true, settings }
}

export async function saveSettings(settings: Settings): Promise<{ ok: true; settings: StoredSettings } | { ok: false }> {
  const result = await request('/api/transition-warnings', {
    method: 'PUT',
    json: {
      enabled: settings.enabled,
      leadMinutes: settings.leadMinutes,
      sound: settings.sound,
      backgroundNotifications: settings.backgroundNotifications,
    },
  })
  if (!result.ok) return { ok: false }
  const saved = parseStoredSettings(result.body)
  if (!saved) return { ok: false }
  return { ok: true, settings: saved }
}

async function request(
  path: string,
  init: { method: string; json?: unknown },
): Promise<{ ok: true; body: unknown } | { ok: false }> {
  try {
    const response = await fetch(path, {
      method: init.method,
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        ...(init.json !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: init.json !== undefined ? JSON.stringify(init.json) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (!response.ok) return { ok: false }
    return { ok: true, body: (await response.json()) as unknown }
  } catch {
    return { ok: false }
  }
}
