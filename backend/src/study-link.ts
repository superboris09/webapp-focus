/**
 * Optional timetable links stored on Pomodoro, notes, and check-in rows.
 * The timetable itself is not in SQLite, so an id is accepted when it is a
 * UUID. Missing or blank means unlinked. Another student's row is never
 * reached through these helpers; callers still scope every write.
 */

const LINK_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export type StudyLink = {
  moduleId: string | null
  taskId: string | null
}

export const EMPTY_STUDY_LINK: StudyLink = { moduleId: null, taskId: null }

export function isStudyLinkId(value: string): boolean {
  return LINK_ID.test(value)
}

/** Null, omitted, or blank is unlinked. Any other value must be a UUID. */
export function parseStudyLinkId(value: unknown): { ok: true; id: string | null } | { ok: false } {
  if (value === undefined || value === null || value === '') return { ok: true, id: null }
  if (typeof value !== 'string' || !isStudyLinkId(value)) return { ok: false }
  return { ok: true, id: value.toLowerCase() }
}

export function readStudyLink(
  body: Record<string, unknown>,
): { ok: true; present: boolean; link: StudyLink } | { ok: false } {
  const hasModule = Object.hasOwn(body, 'moduleId')
  const hasTask = Object.hasOwn(body, 'taskId')
  if (!hasModule && !hasTask) return { ok: true, present: false, link: { ...EMPTY_STUDY_LINK } }
  const moduleId = parseStudyLinkId(hasModule ? body.moduleId : null)
  const taskId = parseStudyLinkId(hasTask ? body.taskId : null)
  if (!moduleId.ok || !taskId.ok) return { ok: false }
  return { ok: true, present: true, link: { moduleId: moduleId.id, taskId: taskId.id } }
}

export function linkOrEmpty(moduleId: string | null | undefined, taskId: string | null | undefined): StudyLink {
  return {
    moduleId: typeof moduleId === 'string' && moduleId.length > 0 ? moduleId : null,
    taskId: typeof taskId === 'string' && taskId.length > 0 ? taskId : null,
  }
}

/** A note's own link wins. Otherwise the topic's link is used. */
export function resolvedNoteLink(note: {
  moduleId?: string | null
  taskId?: string | null
  topicModuleId?: string | null
  topicTaskId?: string | null
}): StudyLink {
  const own = linkOrEmpty(note.moduleId, note.taskId)
  if (own.moduleId || own.taskId) return own
  return linkOrEmpty(note.topicModuleId, note.topicTaskId)
}
