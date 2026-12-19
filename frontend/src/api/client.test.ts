import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { ApiError, apiGet } from './client.ts'
import { getHealth } from './health.ts'

describe('api client', () => {
  it('loads health through GET /api/health', async () => {
    let requested = ''

    const health = await getHealth({
      baseUrl: 'http://127.0.0.1:5173',
      fetch: async (input) => {
        requested = String(input)
        return Response.json({ status: 'ok' })
      },
    })

    assert.equal(requested, 'http://127.0.0.1:5173/api/health')
    assert.deepEqual(health, { status: 'ok' })
  })

  it('uses a same-origin path when no base URL is set', async () => {
    let requested = ''

    await apiGet('/api/health', {
      fetch: async (input) => {
        requested = String(input)
        return Response.json({ status: 'ok' })
      },
    })

    assert.equal(requested, '/api/health')
  })

  it('throws ApiError when the response is not ok', async () => {
    await assert.rejects(
      () =>
        getHealth({
          fetch: async () => new Response('unavailable', { status: 503 }),
        }),
      (error: unknown) => error instanceof ApiError && error.status === 503,
    )
  })
})
