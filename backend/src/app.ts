/**
 * Composition root for one modular monolith.
 * This file does not listen. `src/main.ts` opens the database and starts the HTTP API.
 *
 * Later, still inside this one process:
 * - a Postgres driver behind the same repository interfaces
 * - one worker for AI and reminders
 *
 * Per-student data isolation is a rule of this process, not a second service.
 * Accounts, login sessions, focus sessions, note metadata, brain dump items, check-ins,
 * weekly reflections, and transition-warning preferences are repositories.
 * SQL stays in the storage adapters. A focus session started with a session cookie belongs
 * to that student. Anonymous timers stay unattached.
 * The frontend public site, login, and signup stay in the frontend modules.
 */

import Fastify, { type FastifyInstance } from 'fastify'

import { createAccountExport } from './account-export/index.js'
import { createBrainDump, saveThoughtAsNote } from './brain-dump/index.js'
import { SqliteBrainDumpRepository } from './brain-dump/sqlite-repository.js'
import { createCheckIn } from './check-in/index.js'
import { SqliteCheckInRepository } from './check-in/sqlite-repository.js'
import { createFlashcards, SqliteFlashcardWorkspaceRepository } from './flashcards/index.js'
import { SqliteLearningDocumentRepository } from './learning-docs/sqlite-repository.js'
import { createAuthRateLimiter } from './identity/auth-rate-limit.js'
import { createIdentity } from './identity/index.js'
import {
  createMailer,
  readMailConfig,
  type MailHttp,
  type MailRuntimeConfig,
  type Mailer,
} from './identity/mail.js'
import { createOAuth } from './identity/oauth.js'
import { readOAuthConfig, type OAuthRuntimeConfig } from './identity/oauth-config.js'
import type { OAuthHttp } from './identity/oauth-providers.js'
import {
  SqliteOAuthPendingRepository,
  SqliteOAuthStateRepository,
  SqliteSocialIdentityRepository,
} from './identity/oauth-sqlite-repository.js'
import { createPasswordReset } from './identity/password-reset.js'
import {
  SqliteAccountRepository,
  SqlitePasswordResetRepository,
  SqliteSessionRepository,
} from './identity/sqlite-repository.js'
import healthRoutes from './modules/health/health.routes.js'
import { createNotes } from './notes/index.js'
import { SqliteNoteRepository } from './notes/sqlite-repository.js'
import { createPerformance } from './performance/index.js'
import { createPlanning } from './planning/index.js'
import { handleLearningActivityRequest, handlePlanningSettingsRequest } from './planning/learning-http.js'
import { createLearningActivityService, createPlanningSettingsService } from './planning/learning-service.js'
import { SqliteFocusSessionRepository } from './planning/sqlite-repository.js'
import { SqliteStudyTimeRepository } from './planning/sqlite-study-repository.js'
import { publicSite } from './public/index.js'
import { createReflection } from './reflection/index.js'
import { SqliteReflectionRepository } from './reflection/sqlite-repository.js'
import type { SqlDatabase } from './storage/sql.js'
import { createStudyModules, SqliteStudyModuleRepository } from './study-modules/index.js'
import { createStudyOrganizer } from './study-organizer/index.js'
import { createTransitionWarnings } from './transition/index.js'
import { SqliteTransitionRepository } from './transition/sqlite-repository.js'

export type BuildAppOptions = {
  logger?: boolean
}

export type CreateAppOptions = {
  now?: () => number
  oauth?: OAuthRuntimeConfig
  oauthHttp?: OAuthHttp
  mail?: MailRuntimeConfig
  mailHttp?: MailHttp
  mailer?: Mailer
}

/** Lightweight Fastify instance exposing `/api/health` for compatibility health-route tests. */
export async function buildApp(options: BuildAppOptions = {}): Promise<FastifyInstance> {
  const app = Fastify({
    logger: options.logger ?? true,
  })
  await app.register(healthRoutes, { prefix: '/api' })
  return app
}

/** Modules composed into the single production application. */
export function createApp(db: SqlDatabase, options?: CreateAppOptions) {
  const notes = createNotes(new SqliteNoteRepository(db))
  const flashcards = createFlashcards(new SqliteFlashcardWorkspaceRepository(db))
  const rateLimits = options?.now
    ? createAuthRateLimiter(db, { now: options.now })
    : createAuthRateLimiter(db)

  const accounts = new SqliteAccountRepository(db)
  const sessions = new SqliteSessionRepository(db)
  const identity = createIdentity(accounts, sessions, rateLimits, {
    ...(options?.now ? { now: options.now } : {}),
    removeGuestFiles: async (studentId) => {
      await notes.removeStudentFiles(studentId)
      await flashcards.removeStudentFiles(studentId)
    },
  })

  const studyModules = createStudyModules(new SqliteStudyModuleRepository(db))
  const planningSettings = createPlanningSettingsService(new SqliteLearningDocumentRepository(db, 'planning_settings'))
  const learningActivity = createLearningActivityService(new SqliteLearningDocumentRepository(db, 'learning_activity'), {
    modules: (studentId) => studyModules.revision(studentId),
    planning: (studentId) => planningSettings.load(studentId).revision,
  })
  const studyOrganizer = createStudyOrganizer(new SqliteLearningDocumentRepository(db, 'study_organizer'))
  const planning = createPlanning(new SqliteFocusSessionRepository(db), new SqliteStudyTimeRepository(db))
  const checkIn = createCheckIn(new SqliteCheckInRepository(db))
  const reflection = createReflection(new SqliteReflectionRepository(db))
  const transitionWarnings = createTransitionWarnings(new SqliteTransitionRepository(db))
  const brainDump = createBrainDump(new SqliteBrainDumpRepository(db), {
    save(studentId, text) {
      return saveThoughtAsNote(
        (ownerId, headers, stream) => notes.uploadDocuments(ownerId, headers, stream),
        studentId,
        text,
      )
    },
    async remove(studentId, documentId) {
      await notes.deleteDocument(studentId, documentId)
    },
  })
  const accountExport = createAccountExport(
    {
      studyModules,
      planningSettings,
      learningActivity,
      studyOrganizer,
      planning,
      notes,
      brainDump,
      checkIn,
      reflection,
      transitionWarnings,
      flashcards,
    },
    options?.now ? () => new Date(options.now!()) : undefined,
  )

  const oauthConfig = options?.oauth ?? readOAuthConfig()
  const mailer =
    options?.mailer ??
    createMailer(
      options?.mail ?? readMailConfig(process.env, oauthConfig.publicBaseUrl),
      options?.mailHttp,
    )

  return {
    identity: {
      name: 'identity' as const,
      implemented: true as const,
      ...identity,
    },
    passwordReset: createPasswordReset({
      accounts,
      sessions,
      tokens: new SqlitePasswordResetRepository(db),
      mailer,
      publicBaseUrl: oauthConfig.publicBaseUrl,
      limits: rateLimits,
      ...(options?.now ? { now: options.now } : {}),
    }),
    rateLimits,
    purgeExpiredGuests() {
      return identity.purgeExpiredGuests()
    },
    oauth: createOAuth({
      config: oauthConfig,
      identity,
      accounts,
      identities: new SqliteSocialIdentityRepository(db),
      states: new SqliteOAuthStateRepository(db),
      pending: new SqliteOAuthPendingRepository(db),
      ...(options?.oauthHttp ? { http: options.oauthHttp } : {}),
      ...(options?.now ? { now: options.now } : {}),
    }),
    planning,
    public: publicSite,
    notes,
    studyModules,
    planningSettings: {
      load(studentId: string) {
        return planningSettings.load(studentId)
      },
      handleRequest(
        req: Parameters<typeof handlePlanningSettingsRequest>[0],
        res: Parameters<typeof handlePlanningSettingsRequest>[1],
        studentId: string,
        sendJson: Parameters<typeof handlePlanningSettingsRequest>[4],
      ) {
        return handlePlanningSettingsRequest(req, res, studentId, planningSettings, sendJson)
      },
    },
    learningActivity: {
      load(studentId: string) {
        return learningActivity.load(studentId)
      },
      handleRequest(
        req: Parameters<typeof handleLearningActivityRequest>[0],
        res: Parameters<typeof handleLearningActivityRequest>[1],
        studentId: string,
        sendJson: Parameters<typeof handleLearningActivityRequest>[4],
      ) {
        return handleLearningActivityRequest(req, res, studentId, learningActivity, sendJson)
      },
    },
    studyOrganizer,
    flashcards,
    checkIn,
    performance: options?.now
      ? createPerformance(db, () => new Date(options.now!()))
      : createPerformance(db),
    reflection,
    transitionWarnings,
    brainDump,
    accountExport,
  }
}

export type App = ReturnType<typeof createApp>
