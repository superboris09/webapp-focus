import { apiGet, type ApiClientOptions } from './client.ts'

export type HealthResponse = {
  status: string
}

export function getHealth(options?: ApiClientOptions): Promise<HealthResponse> {
  return apiGet<HealthResponse>('/api/health', options)
}
