export class LearningBlockNotFoundError extends Error {
  constructor() { super('Dieser Lernblock wurde nicht gefunden. Bitte den Kalender neu laden.'); this.name = 'LearningBlockNotFoundError' }
}
export class LearningBlockStorageError extends Error {
  constructor(message: string, cause: unknown) { super(message, { cause }); this.name = 'LearningBlockStorageError' }
}
export class PlanAcceptanceConflictError extends Error {
  constructor(message = 'Die Ausgangsdaten des Wochenplans wurden geändert. Bitte neu laden und einen neuen Vorschlag erstellen.') {
    super(message); this.name = 'PlanAcceptanceConflictError'
  }
}
export class ActivityRevisionConflictError extends PlanAcceptanceConflictError {
  constructor() { super('Die Lernaktivitäten wurden zwischenzeitlich geändert. Bitte neu laden und die Eingaben prüfen.'); this.name = 'ActivityRevisionConflictError' }
}
