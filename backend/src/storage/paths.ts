import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const backendRoot = join(dirname(fileURLToPath(import.meta.url)), '../..')

/** Numbered SQL files applied at startup. */
export const migrationsDirectory = join(backendRoot, 'migrations')

/** Default SQLite file. `backend/data/` is gitignored. */
export const defaultSqlitePath = join(backendRoot, 'data', 'app.db')

/**
 * JSON file written by the previous focus-session store.
 * Imported once, then renamed to `focus-sessions.json.imported`.
 */
export const legacyFocusSessionsPath = process.env.FOCUS_SESSION_FILE ?? join(backendRoot, 'data', 'focus-sessions.json')
