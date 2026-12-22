import { t } from '../../i18n/translate'
export class LearningBlockNotFoundError extends Error {
  constructor() { super(t('timetable.blocks.notFound')); this.name = 'LearningBlockNotFoundError' }
}
export class LearningBlockStorageError extends Error {
  constructor(message: string, cause: unknown) { super(message, { cause }); this.name = 'LearningBlockStorageError' }
}
export class PlanAcceptanceConflictError extends Error {
  constructor(message = t('timetable.blocks.planConflict')) {
    super(message); this.name = 'PlanAcceptanceConflictError'
  }
}
export class ActivityRevisionConflictError extends PlanAcceptanceConflictError {
  constructor() { super(t('timetable.blocks.activityConflict')); this.name = 'ActivityRevisionConflictError' }
}
