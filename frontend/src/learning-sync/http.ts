const TIMEOUT_MS = 20_000

export class LearningSyncError extends Error {
  readonly status: number
  readonly code: string | null

  constructor(status: number, message: string, code: string | null = null) {
    super(message)
    this.name = 'LearningSyncError'
    this.status = status
    this.code = code
  }
}

export async function learningJson<T>(
  path: string,
  init: { method?: string; body?: unknown; timeoutMs?: number } = {},
): Promise<T> {
  let response: Response
  try {
    response = await fetch(path, {
      method: init.method ?? 'GET',
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(init.timeoutMs ?? TIMEOUT_MS),
    })
  } catch {
    throw new LearningSyncError(0, 'The account could not be reached. This change was not saved.')
  }
  const text = await response.text()
  let body: unknown = null
  if (text) {
    try {
      body = JSON.parse(text) as unknown
    } catch {
      throw new LearningSyncError(response.status, 'The account could not save this change.')
    }
  }
  if (!response.ok) {
    const code = body && typeof body === 'object' && 'error' in body && typeof body.error === 'string' ? body.error : null
    const message =
      body && typeof body === 'object' && 'message' in body && typeof body.message === 'string'
        ? body.message
        : 'The account could not save this change.'
    throw new LearningSyncError(response.status, message, code)
  }
  return body as T
}

export async function learningPutBytes(path: string, bytes: string): Promise<unknown> {
  let response: Response
  try {
    response = await fetch(path, {
      method: 'PUT',
      credentials: 'include',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: bytes,
      signal: AbortSignal.timeout(120_000),
    })
  } catch {
    throw new LearningSyncError(0, 'The account could not be reached. This change was not saved.')
  }
  const text = await response.text()
  const body = text ? (JSON.parse(text) as unknown) : null
  if (!response.ok) {
    const message =
      body && typeof body === 'object' && 'message' in body && typeof body.message === 'string'
        ? body.message
        : 'The account could not save this change.'
    throw new LearningSyncError(response.status, message)
  }
  return body
}
