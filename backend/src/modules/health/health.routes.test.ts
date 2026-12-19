import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { buildApp } from '../../app.js'

describe('GET /api/health', () => {
  it('returns status ok', async () => {
    const app = await buildApp({ logger: false })

    try {
      const response = await app.inject({
        method: 'GET',
        url: '/api/health',
      })

      assert.equal(response.statusCode, 200)
      assert.deepEqual(response.json(), { status: 'ok' })
    } finally {
      await app.close()
    }
  })
})
