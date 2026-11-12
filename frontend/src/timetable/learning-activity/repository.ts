import type { SessionCommand, SessionValidationContext } from '../sessions/types'
import type { LearningActivityDocument, SessionWriteResult } from './types'

/** Backend adapters must atomically validate the revision and persist the complete change. */
export interface LearningActivityRepository {
  load(): Promise<LearningActivityDocument>
  recordSession(command: SessionCommand, expectedRevision: number, context: SessionValidationContext): Promise<SessionWriteResult>
  archiveBlock(id: string, expectedRevision: number): Promise<LearningActivityDocument>
  getLoadedDocument(): LearningActivityDocument | null
}
