/**
 * Composition root for one modular monolith.
 * This file does not listen. src/main.ts starts the HTTP API in this same process.
 *
 * Later, still inside this one process:
 * - managed Postgres
 * - one worker for AI and reminders
 *
 * Per-student data isolation is a rule of this process, not a second service.
 * Identity accounts and focus sessions are in memory in this process.
 * A focus session started with a session cookie belongs to that student.
 * Anonymous timers stay unattached. There is no database in this slice.
 * The frontend public site, login, and signup stay in the frontend modules.
 */

import { identity } from './identity'
import { planning } from './planning'
import { publicSite } from './public'

/** Modules composed into the single application. */
export const app = {
  identity,
  planning,
  public: publicSite,
}
