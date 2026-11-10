import Fastify, { type FastifyInstance } from 'fastify'
import healthRoutes from './modules/health/health.routes.js'

export type BuildAppOptions = {
  logger?: boolean
}

export async function buildApp(options: BuildAppOptions = {}): Promise<FastifyInstance> {
  const app = Fastify({
    logger: options.logger ?? true,
  })

  await app.register(healthRoutes, { prefix: '/api' })

  return app
}

/**
 * Composition root for one modular monolith.
 * This file does not listen. src/main.ts starts the HTTP API in this same process.
 *
 * Later, still inside this one process:
 * - managed Postgres
 * - one worker for AI and reminders
 *
 * Per-student data isolation is a rule of this process, not a second service.
 * Identity accounts are in memory in this process.
 * Focus sessions are a JSON file in this process, not a separate database.
 * A focus session started with a session cookie belongs to that student.
 * Anonymous timers stay unattached.
 * The frontend public site, login, and signup stay in the frontend modules.
 */

import { identity } from './identity/index.js'
import { planning } from './planning/index.js'
import { publicSite } from './public/index.js'

/** Modules composed into the single application. */
export const app = {
  identity,
  planning,
  public: publicSite,
}
