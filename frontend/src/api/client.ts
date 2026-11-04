export type ApiClientOptions = {
  baseUrl?: string
  fetch?: typeof globalThis.fetch
}

export class ApiError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

export async function apiGet<T>(path: string, options: ApiClientOptions = {}): Promise<T> {
  const fetchImpl = options.fetch ?? globalThis.fetch
  const baseUrl = options.baseUrl?.replace(/\/$/, '') ?? ''
  const response = await fetchImpl(`${baseUrl}${path}`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  })

  if (!response.ok) {
    throw new ApiError(response.status, `GET ${path} failed with status ${response.status}`)
  }

  return (await response.json()) as T
}
