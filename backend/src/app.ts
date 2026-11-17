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

import { createIdentity } from './identity/index.js'
import { SqliteAccountRepository, SqliteSessionRepository } from './identity/sqlite-repository.js'
import { createNotes } from './notes/index.js'
import { SqliteNoteRepository } from './notes/sqlite-repository.js'
import { createPlanning } from './planning/index.js'
import { SqliteFocusSessionRepository } from './planning/sqlite-repository.js'
import { SqliteStudyTimeRepository } from './planning/sqlite-study-repository.js'
import { publicSite } from './public/index.js'
import type { SqlDatabase } from './storage/sql.js'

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
