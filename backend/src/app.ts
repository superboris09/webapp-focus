/**
 * Composition root for one modular monolith.
 * Not a server. Nothing here listens, connects to a database, or starts a worker.
 *
 * Later, still inside this one process:
 * - a stateless HTTP API
 * - managed Postgres
 * - one worker for AI and reminders
 *
 * Per-student data isolation is a rule of this process, not a second service.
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
