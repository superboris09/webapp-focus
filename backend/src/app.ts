import Fastify, { type FastifyInstance } from 'fastify'
import healthRoutes from './modules/health/health.routes.js'

import { createIdentity } from './identity'
import { SqliteAccountRepository, SqliteSessionRepository } from './identity/sqlite-repository'
import { createNotes } from './notes'
import { SqliteNoteRepository } from './notes/sqlite-repository'
import { createPlanning } from './planning'
import { SqliteFocusSessionRepository } from './planning/sqlite-repository'
import { SqliteStudyTimeRepository } from './planning/sqlite-study-repository'
import { publicSite } from './public'
import type { SqlDatabase } from './storage/sql'

export type BuildAppOptions = {
  logger?: boolean
}

/** Fastify app for the health route. The student API listens from src/http/server.ts. */
export async function buildApp(options: BuildAppOptions = {}): Promise<FastifyInstance> {
  const app = Fastify({
    logger: options.logger ?? true,
  })

  await app.register(healthRoutes, { prefix: '/api' })

  return app
}

/**
 * Composition root for one modular monolith.
 * This file does not listen. src/main.ts opens the database and starts the HTTP API.
 *
 * Later, still inside this one process:
 * - a Postgres driver behind the same repository interfaces
 * - one worker for AI and reminders
 *
 * Per-student data isolation is a rule of this process, not a second service.
 * Accounts, login sessions, focus sessions, and note metadata are repositories.
 * SQL stays in the storage adapters. A focus session started with a session cookie belongs
 * to that student. Anonymous timers stay unattached.
 * The frontend public site, login, and signup stay in the frontend modules.
 */

/** Modules composed into the single application. */
export function createApp(db: SqlDatabase) {
  return {
    identity: {
      name: 'identity' as const,
      implemented: true as const,
      ...createIdentity(new SqliteAccountRepository(db), new SqliteSessionRepository(db)),
    },
    planning: createPlanning(new SqliteFocusSessionRepository(db), new SqliteStudyTimeRepository(db)),
    public: publicSite,
    notes: createNotes(new SqliteNoteRepository(db)),
  }
}

export type App = ReturnType<typeof createApp>
